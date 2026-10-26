/**
 * Tarefa 1.4: o cache de membros — a **única** tabela de cadastro que fica no
 * SQLite, porque é cache (§4.3). A grade dos selos mora em git; isto aqui é o
 * que o `GET /team` disse na última vez.
 *
 * A regra que não se deduz do schema: **quem sai não é apagado.** Ganha
 * `missing_since`, e é isso que permite dizer "o id 123456 era Kevin, visto por
 * último em 02/10" em vez de "id desconhecido" — a diferença entre um aviso que
 * dá para agir e um que só assusta.
 */
import type { DatabaseSync } from 'node:sqlite';
import { agora, emTransacao } from '../../lib/db.ts';
import { ErroEsperado } from '../erros.ts';
import type { ClienteClickUp } from './client.ts';

export interface Membro {
  readonly id: number;
  readonly username: string;
  readonly email: string | undefined;
  readonly teamId: string;
  /** Quando o `GET /team` viu esta pessoa por último. */
  readonly vistoEm: string;
  /** Desde quando ela não aparece mais. `undefined` = está no workspace. */
  readonly ausenteDesde: string | undefined;
}

export interface ResumoDaAtualizacao {
  readonly presentes: number;
  readonly novos: number;
  /** Ganharam `missing_since` **nesta** rodada. */
  readonly sairam: readonly Membro[];
  readonly voltaram: number;
  /**
   * Entradas que o `GET /team` trouxe **sem `username`**: convite que a pessoa
   * ainda não aceitou, com e-mail e nada mais. Ficam fora do cache, porque não
   * dá para atribuir tarefa a quem não entrou — mas o número é **dito**, porque
   * "o workspace tem 74 pessoas e o cache tem 72" é a pergunta que alguém faria
   * depois, e silêncio aqui pareceria perda de dado.
   */
  readonly convitesPendentes: number;
  readonly workspaces: readonly { readonly id: string; readonly nome: string; readonly membros: number }[];
  readonly requisicoes: number;
}

/** O que o `GET /team` devolve, no pedaço que interessa. */
interface RespostaDeTeams {
  readonly teams?: readonly {
    readonly id?: string | number;
    readonly name?: string;
    readonly members?: readonly {
      readonly user?: { readonly id?: number; readonly username?: string; readonly email?: string };
    }[];
  }[];
}

/**
 * Relê o workspace e atualiza o cache. Uma requisição, e **nenhuma escrita no
 * ClickUp**: é o `GET /team` e nada mais.
 */
export async function atualizarCacheDeMembros(
  db: DatabaseSync,
  cliente: ClienteClickUp,
  quando: string = agora(),
): Promise<ResumoDaAtualizacao> {
  const antes = cliente.requisicoes();
  const resposta = await cliente.get<RespostaDeTeams>('/team');
  const teams = resposta.teams ?? [];

  if (teams.length === 0) {
    throw new ErroEsperado(
      'o ClickUp respondeu sem nenhum workspace para este token.',
      'Sem workspace não há membros para resolver nome nenhum. Confira se o token é da conta certa.',
    );
  }

  const vistos = new Map<number, { username: string; email: string | undefined; teamId: string }>();
  const workspaces: { id: string; nome: string; membros: number }[] = [];
  const problemas: string[] = [];
  let convitesPendentes = 0;

  for (const team of teams) {
    const teamId = team.id === undefined ? undefined : String(team.id);
    if (!teamId) {
      problemas.push('um workspace veio sem id');
      continue;
    }
    let contados = 0;
    for (const membro of team.members ?? []) {
      const id = membro.user?.id;
      const username = membro.user?.username?.trim();
      if (typeof id !== 'number' || !username) {
        // Convite pendente vem sem `username`: não é erro, é gente que ainda
        // não aceitou. Fica fora do cache porque não dá para atribuir tarefa —
        // e entra na contagem para a ausência não parecer dado perdido.
        convitesPendentes += 1;
        continue;
      }
      vistos.set(id, { username, email: membro.user?.email?.trim() || undefined, teamId });
      contados += 1;
    }
    workspaces.push({ id: teamId, nome: team.name?.trim() || teamId, membros: contados });
  }

  if (problemas.length > 0) {
    throw new ErroEsperado(`a resposta do ClickUp veio malformada: ${problemas.join('; ')}.`);
  }

  const idsDosWorkspaces = new Set(workspaces.map((w) => w.id));

  return emTransacao(db, () => {
    const anteriores = new Map(
      lerCacheDeMembros(db, { incluirAusentes: true }).map((m) => [m.id, m] as const),
    );

    const upsert = db.prepare(
      `INSERT INTO clickup_members (clickup_user_id, username, email, team_id, seen_at, missing_since)
       VALUES (?, ?, ?, ?, ?, NULL)
       ON CONFLICT (clickup_user_id) DO UPDATE SET
         username = excluded.username,
         email = excluded.email,
         team_id = excluded.team_id,
         seen_at = excluded.seen_at,
         missing_since = NULL`,
    );

    let novos = 0;
    let voltaram = 0;
    for (const [id, dados] of vistos) {
      const anterior = anteriores.get(id);
      if (anterior === undefined) novos += 1;
      else if (anterior.ausenteDesde !== undefined) voltaram += 1;
      upsert.run(id, dados.username, dados.email ?? null, dados.teamId, quando);
    }

    // Quem sai ganha data, nunca DELETE. E só se o workspace dela esteve nesta
    // resposta: um token que alcança menos workspaces que antes não deve marcar
    // meio cadastro como ausente.
    const marcar = db.prepare(
      'UPDATE clickup_members SET missing_since = ? WHERE clickup_user_id = ? AND missing_since IS NULL',
    );
    const sairam: Membro[] = [];
    for (const [id, membro] of anteriores) {
      if (vistos.has(id)) continue;
      if (!idsDosWorkspaces.has(membro.teamId)) continue;
      if (membro.ausenteDesde !== undefined) continue;
      marcar.run(quando, id);
      sairam.push({ ...membro, ausenteDesde: quando });
    }

    return {
      presentes: vistos.size,
      novos,
      sairam,
      voltaram,
      convitesPendentes,
      workspaces,
      requisicoes: cliente.requisicoes() - antes,
    };
  });
}

interface LinhaDeMembro {
  clickup_user_id: number;
  username: string;
  email: string | null;
  team_id: string;
  seen_at: string;
  missing_since: string | null;
}

/** O cache como está. Por padrão **sem** quem saiu — quem quer os dois pede. */
export function lerCacheDeMembros(
  db: DatabaseSync,
  opcoes: { readonly incluirAusentes?: boolean } = {},
): readonly Membro[] {
  const sql = opcoes.incluirAusentes
    ? 'SELECT * FROM clickup_members ORDER BY username'
    : 'SELECT * FROM clickup_members WHERE missing_since IS NULL ORDER BY username';
  return (db.prepare(sql).all() as unknown as LinhaDeMembro[]).map(comoMembro);
}

export function membroPorId(db: DatabaseSync, id: number): Membro | undefined {
  const linha = db.prepare('SELECT * FROM clickup_members WHERE clickup_user_id = ?').get(id) as unknown as
    | LinhaDeMembro
    | undefined;
  return linha ? comoMembro(linha) : undefined;
}

function comoMembro(l: LinhaDeMembro): Membro {
  return {
    id: l.clickup_user_id,
    username: l.username,
    email: l.email ?? undefined,
    teamId: l.team_id,
    vistoEm: l.seen_at,
    ausenteDesde: l.missing_since ?? undefined,
  };
}

/** A frase que o §4.3 pede que seja dizível, para id que não está mais lá. */
export function descreverMembro(m: Membro): string {
  const quando = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
  return m.ausenteDesde === undefined
    ? `${m.username} (id ${m.id})`
    : `o id ${m.id} era ${m.username}, visto por último em ${quando(m.vistoEm)}`;
}
