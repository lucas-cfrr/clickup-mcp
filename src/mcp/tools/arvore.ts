import { z } from 'zod';
import { type Arvore, lerArvore } from '../../core/clickup/arvore.ts';
import type { ClienteClickUp } from '../../core/clickup/client.ts';
import { ErroEsperado } from '../../core/erros.ts';
import { ONDE_POR_O_TOKEN } from '../../lib/config.ts';

export const SAIDA = z.object({
  requisicoes: z.number(),
  do_cache: z.boolean(),
  workspaces: z
    .array(
      z.object({
        id: z.string(),
        nome: z.string(),
        spaces: z.array(z.object({ id: z.string(), nome: z.string() })),
      }),
    )
    .optional(),
  space: z
    .object({
      id: z.string(),
      nome: z.string(),
      pastas: z.array(
        z.object({
          id: z.string(),
          nome: z.string(),
          listas: z.array(z.object({ id: z.string(), nome: z.string(), tarefas: z.number().optional() })),
        }),
      ),
      listas_sem_pasta: z.array(
        z.object({ id: z.string(), nome: z.string(), tarefas: z.number().optional() }),
      ),
    })
    .optional(),
});

export type Saida = z.infer<typeof SAIDA>;

export async function arvore(opcoes: {
  readonly cliente: ClienteClickUp | undefined;
  readonly space?: string | undefined;
}): Promise<Saida> {
  if (!opcoes.cliente) {
    throw new ErroEsperado('para ler a árvore do ClickUp é preciso um token.', ONDE_POR_O_TOKEN);
  }

  const a = await lerArvore({
    cliente: opcoes.cliente,
    ...(opcoes.space === undefined ? {} : { space: opcoes.space }),
  });
  return comoSaida(a);
}

function comoSaida(a: Arvore): Saida {
  return {
    requisicoes: a.requisicoes,
    do_cache: a.doCache,
    ...(a.workspaces === undefined
      ? {}
      : {
          workspaces: a.workspaces.map((w) => ({
            id: w.id,
            nome: w.nome,
            spaces: w.spaces.map((s) => ({ id: s.id, nome: s.nome })),
          })),
        }),
    ...(a.space === undefined
      ? {}
      : {
          space: {
            id: a.space.id,
            nome: a.space.nome,
            pastas: a.space.pastas.map((p) => ({
              id: p.id,
              nome: p.nome,
              listas: p.listas.map(comoLista),
            })),
            listas_sem_pasta: a.space.listasSemPasta.map(comoLista),
          },
        }),
  };
}

function comoLista(l: { id: string; nome: string; tarefas: number | undefined }) {
  return { id: l.id, nome: l.nome, ...(l.tarefas === undefined ? {} : { tarefas: l.tarefas }) };
}

/** O texto é o contrato (§3.4), e o id é o que alguém vai copiar daqui. */
export function comoTexto(s: Saida): string {
  const linhas: string[] = [];

  if (s.workspaces) {
    for (const w of s.workspaces) {
      linhas.push(`${w.nome} (workspace ${w.id}) — ${w.spaces.length} space(s):`);
      for (const e of w.spaces) linhas.push(`  space:${e.id.padEnd(12)} ${e.nome}`);
    }
    linhas.push('', 'Para ver pastas e listas de um space, chame de novo com `space`.');
  }

  if (s.space) {
    linhas.push(`${s.space.nome} (space ${s.space.id}):`);
    for (const p of s.space.pastas) {
      linhas.push(`  folder:${p.id.padEnd(12)} ${p.nome}`);
      for (const l of p.listas) {
        linhas.push(
          `    lista ${l.id.padEnd(12)} ${l.nome}${l.tarefas === undefined ? '' : ` (${l.tarefas} tarefas)`}`,
        );
      }
    }
    if (s.space.listas_sem_pasta.length > 0) {
      linhas.push('  listas sem pasta:');
      for (const l of s.space.listas_sem_pasta) {
        linhas.push(
          `    lista ${l.id.padEnd(12)} ${l.nome}${l.tarefas === undefined ? '' : ` (${l.tarefas} tarefas)`}`,
        );
      }
    }
  }

  linhas.push(
    '',
    `${s.requisicoes} requisição(ões)${s.do_cache ? ' (respondido do cache curto)' : ''}. ` +
      'A árvore é para você decidir onde criar: o destino do aplicar vem daqui ou do `space_padrao` do selo.',
  );
  return linhas.join('\n');
}
