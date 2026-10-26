/**
 * Tarefa 3a.3: a árvore do workspace — para **o humano decidir onde criar**, não
 * para o plano descobrir (§8.10). Essa distinção é o que mantém o custo baixo: o
 * destino de um `aplicar` vem do `space_padrao` do selo ou do argumento, nunca de
 * uma varredura.
 *
 * Por isso a leitura é **em dois passos, e rasa por padrão**: sem `space`, só os
 * workspaces e os spaces (2 requisições); com `space`, as pastas com as listas
 * dentro e as listas sem pasta (3). Uma árvore completa de um workspace com 27
 * spaces custaria ~55 requisições — mais da metade da cota de um minuto, para
 * encher a tela de alguém que queria um id.
 *
 * O cache é **curto e em memória**, não em tabela: o processo vive enquanto o
 * host vive (§2.4), e um cache em disco de hierarquia envelheceria sem ninguém
 * para invalidá-lo.
 */
import type { ClienteClickUp } from './client.ts';
import { RELOGIO_REAL, type Relogio } from './balde.ts';

export const TTL_PADRAO_MS = 60_000;

export interface ListaDoClickUp {
  readonly id: string;
  readonly nome: string;
  readonly tarefas: number | undefined;
}

export interface PastaDoClickUp {
  readonly id: string;
  readonly nome: string;
  readonly listas: readonly ListaDoClickUp[];
}

export interface SpaceDoClickUp {
  readonly id: string;
  readonly nome: string;
}

export interface WorkspaceDoClickUp {
  readonly id: string;
  readonly nome: string;
  readonly spaces: readonly SpaceDoClickUp[];
}

export interface Arvore {
  readonly workspaces: readonly WorkspaceDoClickUp[] | undefined;
  readonly space:
    | {
        readonly id: string;
        readonly nome: string;
        readonly pastas: readonly PastaDoClickUp[];
        readonly listasSemPasta: readonly ListaDoClickUp[];
      }
    | undefined;
  readonly requisicoes: number;
  readonly doCache: boolean;
}

interface Entrada {
  readonly valor: unknown;
  readonly em: number;
}

const cache = new Map<string, Entrada>();

/** Para a suíte, e para quando alguém quiser forçar releitura. */
export function limparCacheDaArvore(): void {
  cache.clear();
}

async function comCache<T>(
  chave: string,
  ttl: number,
  relogio: Relogio,
  buscar: () => Promise<T>,
): Promise<{ valor: T; doCache: boolean }> {
  const agora = relogio.agora();
  const guardado = cache.get(chave);
  if (guardado !== undefined && agora - guardado.em < ttl) {
    return { valor: guardado.valor as T, doCache: true };
  }
  const valor = await buscar();
  cache.set(chave, { valor, em: agora });
  return { valor, doCache: false };
}

const texto = (v: unknown, queda: string): string => (v === undefined || v === null ? queda : String(v));

export async function lerArvore(opcoes: {
  readonly cliente: ClienteClickUp;
  readonly space?: string | undefined;
  readonly relogio?: Relogio;
  readonly ttlMs?: number;
}): Promise<Arvore> {
  const relogio = opcoes.relogio ?? RELOGIO_REAL;
  const ttl = opcoes.ttlMs ?? TTL_PADRAO_MS;
  const antes = opcoes.cliente.requisicoes();

  if (opcoes.space === undefined) {
    const { valor, doCache } = await comCache('workspaces', ttl, relogio, async () => {
      const r = await opcoes.cliente.get<{ teams?: readonly { id?: unknown; name?: unknown }[] }>('/team');
      const workspaces: WorkspaceDoClickUp[] = [];
      for (const team of r.teams ?? []) {
        const id = texto(team.id, '');
        if (!id) continue;
        const s = await opcoes.cliente.get<{ spaces?: readonly { id?: unknown; name?: unknown }[] }>(
          `/team/${id}/space`,
          { archived: false },
        );
        workspaces.push({
          id,
          nome: texto(team.name, id),
          spaces: (s.spaces ?? [])
            .filter((e) => texto(e.id, '') !== '')
            .map((e) => ({ id: texto(e.id, ''), nome: texto(e.name, texto(e.id, '')) })),
        });
      }
      return workspaces;
    });

    return {
      workspaces: valor,
      space: undefined,
      requisicoes: opcoes.cliente.requisicoes() - antes,
      doCache,
    };
  }

  const space = opcoes.space;
  const { valor, doCache } = await comCache(`space:${space}`, ttl, relogio, async () => {
    const info = await opcoes.cliente.get<{ id?: unknown; name?: unknown }>(`/space/${space}`);
    // A resposta de `/space/{id}/folder` já traz as listas de cada pasta: uma
    // requisição, não uma por pasta.
    const pastas = await opcoes.cliente.get<{
      folders?: readonly { id?: unknown; name?: unknown; lists?: readonly Record<string, unknown>[] }[];
    }>(`/space/${space}/folder`, { archived: false });
    const soltas = await opcoes.cliente.get<{ lists?: readonly Record<string, unknown>[] }>(
      `/space/${space}/list`,
      { archived: false },
    );

    const comoLista = (l: Record<string, unknown>): ListaDoClickUp => ({
      id: texto(l['id'], ''),
      nome: texto(l['name'], texto(l['id'], '')),
      tarefas: typeof l['task_count'] === 'number' ? l['task_count'] : undefined,
    });

    return {
      id: texto(info.id, space),
      nome: texto(info.name, space),
      pastas: (pastas.folders ?? []).map((f) => ({
        id: texto(f.id, ''),
        nome: texto(f.name, texto(f.id, '')),
        listas: (f.lists ?? []).map(comoLista),
      })),
      listasSemPasta: (soltas.lists ?? []).map(comoLista),
    };
  });

  return {
    workspaces: undefined,
    space: valor,
    requisicoes: opcoes.cliente.requisicoes() - antes,
    doCache,
  };
}
