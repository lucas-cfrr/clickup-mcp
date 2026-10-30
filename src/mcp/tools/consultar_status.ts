/**
 * Tarefa 4b.3: `consultar_status` — **o texto primeiro** (§3.4).
 *
 * É a ferramenta que responde, para os spaces de selo do cadastro, *o que está
 * vencido, o que vence nesta semana, quantas estão em aberto, e como isso se
 * distribui por pessoa*. **Nada escreve no ClickUp**, e a leitura é sob demanda:
 * não há sync, não há cache de estado e não há varredura de fundo — é o que o
 * ▲14 autoriza, nem um passo além.
 *
 * Quatro coisas que decidem a forma desta saída:
 *
 * 1. **As tarefas cruas não cruzam a fronteira do MCP.** O que sai é agregado: o
 *    cubo `selo × pessoa` com os quatro recortes, mais um detalhe **limitado**.
 *    São 579 tarefas lidas na medição do ▲14, e mandá-las ao host estouraria o
 *    orçamento do §3.6 sem responder nada que o agregado não responda.
 * 2. **O cubo é o que faz todo filtro da dash ser local.** Chip de selo, chip de
 *    pessoa e seletor de janela são escolhas sobre o mesmo objeto; nenhuma gasta
 *    requisição depois da resposta inicial (4b.4).
 * 3. **O denominador chama-se `em_aberto`.** Não "total": numa tela, "total" é
 *    lido como *todas as tarefas*, e tarefa sem data de vencimento é invisível
 *    para esta leitura inteira, por pedido. Com o nome certo, o ponto cego fica
 *    dito pelo próprio rótulo (▲14).
 * 4. **Com execução ativa, recusa dizendo** (4b.5). O `aplicar` em voo está
 *    gastando o mesmo teto de 100/min por token, e uma dash que rouba oito fichas
 *    de quem está criando 124 tarefas deixa a estimativa dele mentir. A recusa é a
 *    do ▲12: recusa **com informação** — qual execução, desde quando, e o que
 *    fazer — nunca espera calada.
 */
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { Ambiente } from '../../core/ambiente.ts';
import { capacidadeDoBalde, RITMO_PADRAO } from '../../core/clickup/balde.ts';
import type { ClienteClickUp } from '../../core/clickup/client.ts';
import { lerCacheDeMembros } from '../../core/clickup/membros.ts';
import {
  type Contagem,
  DETALHE_PADRAO,
  JANELA_PADRAO_DIAS,
  type Resumo,
  resumirTarefas,
  TETO_DE_PAGINAS,
  varrerTarefas,
} from '../../core/clickup/tarefas.ts';
import { porSpaceId, spacesDosSelos } from '../../core/selos/spaces.ts';
import { ErroEsperado } from '../../core/erros.ts';
import { travaAtual } from '../../core/trava.ts';
import { ONDE_POR_O_TOKEN } from '../../lib/config.ts';

/**
 * O orçamento da dash inteira, em requisições — a guarda da 4b.5.
 *
 * `TETO_DE_PAGINAS` páginas de varredura, mais **uma** para o `GET /team` quando
 * o cache de membros está vazio e o id do workspace precisa ser descoberto.
 */
export const TETO_DE_REQUISICOES = TETO_DE_PAGINAS + 1;

/**
 * As fichas que ficam para quem está escrevendo.
 *
 * A rajada do balde é `capacidadeDoBalde(85)` = 15 (§8.7). A dash gasta no
 * máximo `TETO_DE_REQUISICOES` = 8, então sobram 7 — e é essa sobra que o
 * `aplicar` encontra quando os dois caíram no mesmo minuto. O teste da 4b.5
 * afirma a soma: orçamento que cresce sem reserva é como esta dash passaria a
 * tomar 429 de quem está criando tarefa.
 */
export const RESERVA_PARA_ESCRITA = 7;

const CONTAGEM = {
  em_aberto: z.number(),
  vencidas: z.number(),
  esta_semana: z.number(),
  proximos_30_dias: z.number(),
};

export const SAIDA = z.object({
  /** O dia local de referência dos recortes. */
  hoje: z.string(),
  janela_dias: z.number(),
  janela: z.object({ de: z.string(), ate: z.string() }),
  subtarefas: z.boolean(),
  totais: z.object(CONTAGEM),
  sem_responsavel: z.object(CONTAGEM),
  selos: z.array(z.object({ selo: z.string(), nome: z.string(), space_id: z.string(), ...CONTAGEM })),
  pessoas: z.array(z.object({ id: z.number(), nome: z.string() })),
  celulas: z.array(
    z.object({
      selo: z.string(),
      /** Ausente é **sem responsável**, que é um quarto do denominador. */
      pessoa: z.number().optional(),
      ...CONTAGEM,
    }),
  ),
  statuses_custom: z.array(z.object({ selo: z.string(), status: z.string(), quantas: z.number() })),
  detalhe: z.array(
    z.object({
      nome: z.string(),
      selo: z.string(),
      lista: z.string(),
      status: z.string(),
      vence: z.string(),
      subtarefa: z.boolean(),
      pessoas: z.array(z.string()),
    }),
  ),
  lidas: z.number(),
  terminais: z.number(),
  requisicoes: z.number(),
  paginas: z.number(),
  teto_de_requisicoes: z.number(),
});

export type Saida = z.infer<typeof SAIDA>;

export interface Contexto {
  readonly ambiente: Ambiente;
  readonly db: DatabaseSync;
  readonly cliente: ClienteClickUp | undefined;
  readonly tokenFp: string | undefined;
  /** Para a suíte: o instante de referência dos recortes. */
  readonly agoraMs?: number | undefined;
}

export async function consultarStatus(
  c: Contexto,
  args: {
    readonly selos?: readonly string[] | undefined;
    readonly janela_dias?: number | undefined;
    readonly subtarefas?: boolean | undefined;
    readonly limite?: number | undefined;
  } = {},
): Promise<Saida> {
  if (!c.cliente) {
    throw new ErroEsperado('para ler o status das tarefas é preciso um token.', ONDE_POR_O_TOKEN);
  }

  // A recusa vem ANTES de qualquer requisição: gastar ficha e depois descobrir
  // que havia uma execução ativa é o oposto de proteger o orçamento dela.
  recusarSeHaExecucaoAtiva(c);

  const spaces = spacesDosSelos(c.ambiente, args.selos);
  const subtarefas = args.subtarefas ?? true;
  const janelaDias = args.janela_dias ?? JANELA_PADRAO_DIAS;
  const agoraMs = c.agoraMs ?? Date.now();

  const antes = c.cliente.requisicoes();
  const teamId = await idDoWorkspace(c, c.cliente);
  const varredura = await varrerTarefas({
    cliente: c.cliente,
    teamId,
    spaceIds: spaces.map((s) => s.spaceId),
    agoraMs,
    janelaDias,
    subtarefas,
  });

  const resumo = resumirTarefas({
    tarefas: varredura.tarefas,
    agoraMs,
    janelaDias,
    subtarefas,
    selosPorSpace: porSpaceId(spaces),
    detalhe: args.limite ?? DETALHE_PADRAO,
  });

  return comoSaida(resumo, {
    janela: varredura.janela,
    lidas: varredura.lidas,
    terminais: varredura.terminais,
    requisicoes: c.cliente.requisicoes() - antes,
    paginas: varredura.paginas,
  });
}

/**
 * O id do workspace, **do cache de membros** quando possível.
 *
 * O cache já guarda o `team_id` de cada pessoa (1.4), então o caminho normal
 * custa **zero** requisição. O `GET /team` é a queda para quem nunca rodou
 * `membros` — uma requisição, contada no orçamento da 4b.5.
 */
export async function idDoWorkspace(c: Contexto, cliente: ClienteClickUp): Promise<string> {
  const doCache = lerCacheDeMembros(c.db, { incluirAusentes: true }).find((m) => m.teamId !== '');
  if (doCache !== undefined) return doCache.teamId;

  const r = await cliente.get<{ teams?: readonly { id?: unknown }[] }>('/team');
  const id = r.teams?.[0]?.id;
  if (id === undefined || id === null || String(id) === '') {
    throw new ErroEsperado(
      'o ClickUp respondeu sem nenhum workspace para este token.',
      'Sem workspace não há como varrer tarefa nenhuma. Confira se o token é da conta certa.',
    );
  }
  return String(id);
}

/**
 * A recusa com informação do ▲12, aplicada ao orçamento compartilhado (4b.5).
 *
 * Exportada na fase 4d: a cobrança tem o mesmo motivo para recusar — ela varre
 * as mesmas páginas e gasta do mesmo teto de 100/min — e duas cópias desta
 * decisão divergiriam na primeira vez que uma delas fosse ajustada.
 */
export function recusarSeHaExecucaoAtiva(c: Contexto): void {
  if (c.tokenFp === undefined) return;
  const trava = travaAtual(c.db, c.tokenFp);
  if (trava === undefined) return;

  throw new ErroEsperado(
    `a execução ${trava.execucaoId} está aplicando agora (desde ${trava.desde}), e esta leitura ` +
      `custaria até ${TETO_DE_REQUISICOES} requisições do mesmo teto de 100/min.`,
    'O status é leitura e espera; a criação não. Acompanhe com `status_execucao` (que não toca a ' +
      'API) e rode `consultar_status` quando ela terminar. Para uma fatia menor agora, passe ' +
      '`selos` com um selo só — ainda assim esta chamada vai recusar enquanto a execução durar.',
  );
}

interface ContagemEmSaida {
  readonly em_aberto: number;
  readonly vencidas: number;
  readonly esta_semana: number;
  readonly proximos_30_dias: number;
}

const comoContagem = (c: Contagem): ContagemEmSaida => ({
  em_aberto: c.emAberto,
  vencidas: c.vencidas,
  esta_semana: c.estaSemana,
  proximos_30_dias: c.proximos30,
});

function comoSaida(
  r: Resumo,
  meta: {
    readonly janela: { readonly de: string; readonly ate: string };
    readonly lidas: number;
    readonly terminais: number;
    readonly requisicoes: number;
    readonly paginas: number;
  },
): Saida {
  return {
    hoje: r.hoje,
    janela_dias: r.janelaDias,
    janela: meta.janela,
    subtarefas: r.subtarefas,
    totais: comoContagem(r.totais),
    sem_responsavel: comoContagem(r.semResponsavel),
    selos: r.selos.map((s) => ({
      selo: s.selo,
      nome: s.nome,
      space_id: s.spaceId,
      ...comoContagem(s),
    })),
    pessoas: r.pessoas.map((p) => ({ id: p.id, nome: p.nome })),
    celulas: r.celulas.map((c) => ({
      selo: c.selo,
      ...(c.pessoa === undefined ? {} : { pessoa: c.pessoa }),
      ...comoContagem(c),
    })),
    statuses_custom: r.statusesCustom.map((s) => ({
      selo: s.selo,
      status: s.status,
      quantas: s.quantas,
    })),
    detalhe: r.detalhe.map((d) => ({
      nome: d.nome,
      selo: d.selo,
      lista: d.lista,
      status: d.status,
      vence: d.vence,
      subtarefa: d.ehSubtarefa,
      pessoas: [...d.pessoas],
    })),
    lidas: meta.lidas,
    terminais: meta.terminais,
    requisicoes: meta.requisicoes,
    paginas: meta.paginas,
    teto_de_requisicoes: TETO_DE_REQUISICOES,
  };
}

/** Quantas pessoas aparecem no texto. A tela mostra todas; o texto, as maiores. */
const NO_TEXTO = 5;

/**
 * O texto, que é o contrato (§3.4): tem os três números e os cinco maiores por
 * pessoa, para o host que **não** renderiza app — o Claude Code, por exemplo.
 */
export function comoTexto(s: Saida): string {
  const linhas: string[] = [];

  linhas.push(
    `${s.totais.vencidas} vencidas · ${s.totais.esta_semana} vencem nesta semana · ` +
      `${s.totais.em_aberto} em aberto`,
    `"Em aberto" é o denominador: tem data de vencimento E status de tipo diferente de done/closed. ` +
      'Tarefa sem data de vencimento não aparece em nenhum destes números.',
    `Janela ${s.janela.de} → ${s.janela.ate} (hoje ${s.hoje}), subtarefas ${s.subtarefas ? 'incluídas' : 'fora'}.`,
    '',
  );

  linhas.push('Por selo:');
  for (const selo of s.selos) {
    linhas.push(
      `  ${selo.selo.padEnd(12)} ${String(selo.vencidas).padStart(4)} vencidas · ` +
        `${String(selo.esta_semana).padStart(4)} nesta semana · ${String(selo.em_aberto).padStart(4)} em aberto`,
    );
  }

  const porPessoa = agregarPorPessoa(s);
  linhas.push('', `Por pessoa (as ${NO_TEXTO} maiores de ${porPessoa.length}):`);
  for (const p of porPessoa.slice(0, NO_TEXTO)) {
    linhas.push(
      `  ${p.nome.padEnd(32)} ${String(p.vencidas).padStart(4)} vencidas · ` +
        `${String(p.em_aberto).padStart(4)} em aberto`,
    );
  }
  // A soma por pessoa NÃO fecha com o denominador, e o texto diz por quê — é o
  // achado 1 do §P8b.1, e é a frase que impede alguém de ler o número como erro.
  linhas.push(
    `  ${'(sem responsável)'.padEnd(32)} ${String(s.sem_responsavel.vencidas).padStart(4)} vencidas · ` +
      `${String(s.sem_responsavel.em_aberto).padStart(4)} em aberto`,
    'A soma por pessoa não fecha com o denominador, e está certo: tarefa sem responsável não entra ' +
      'em pessoa nenhuma, e tarefa com duas entra em duas.',
  );

  if (s.statuses_custom.length > 0) {
    const quantas = s.statuses_custom.reduce((soma, x) => soma + x.quantas, 0);
    linhas.push(
      '',
      `Status de tipo \`custom\` (${quantas} de ${s.totais.em_aberto} em aberto):`,
      ...s.statuses_custom.map((x) => `  ${x.selo.padEnd(12)} ${x.status} — ${x.quantas}`),
      'O `type` do ClickUp só marca done e closed como terminais, então um status customizado que na ' +
        'prática encerra o trabalho continua contando como em aberto. Mapear quais encerram é decisão ' +
        'de quem conhece o fluxo, e está adiada de propósito.',
    );
  }

  if (s.detalhe.length > 0) {
    linhas.push('', `As ${s.detalhe.length} com vencimento mais antigo:`);
    for (const d of s.detalhe) {
      linhas.push(
        `  ${d.vence} ${d.selo.padEnd(12)} ${d.nome}` +
          `${d.subtarefa ? ' (subtarefa)' : ''} — ${d.status}` +
          `${d.pessoas.length > 0 ? ` · ${d.pessoas.join(', ')}` : ' · sem responsável'}`,
      );
    }
  }

  linhas.push(
    '',
    `${s.requisicoes} requisição(ões) em ${s.paginas} página(s); ${s.lidas} tarefas lidas, ` +
      `${s.terminais} descartadas por estarem done/closed. Nada foi escrito no ClickUp.`,
  );
  return linhas.join('\n');
}

/** O agregado por pessoa a partir do cubo — a mesma conta que a dash faz local. */
export function agregarPorPessoa(s: Saida): readonly {
  readonly id: number;
  readonly nome: string;
  readonly em_aberto: number;
  readonly vencidas: number;
}[] {
  const nomes = new Map(s.pessoas.map((p) => [p.id, p.nome]));
  const soma = new Map<number, { em_aberto: number; vencidas: number }>();
  for (const c of s.celulas) {
    if (c.pessoa === undefined) continue;
    const atual = soma.get(c.pessoa) ?? { em_aberto: 0, vencidas: 0 };
    atual.em_aberto += c.em_aberto;
    atual.vencidas += c.vencidas;
    soma.set(c.pessoa, atual);
  }
  return [...soma]
    .map(([id, v]) => ({ id, nome: nomes.get(id) ?? `id ${id}`, ...v }))
    .sort((a, b) => b.vencidas - a.vencidas || b.em_aberto - a.em_aberto || a.nome.localeCompare(b.nome));
}

/** Para a guarda da 4b.5, que afirma a soma em vez de confiar em dois números soltos. */
export function orcamentoCabeNaRajada(ritmoPorMinuto: number = RITMO_PADRAO): boolean {
  return TETO_DE_REQUISICOES + RESERVA_PARA_ESCRITA <= capacidadeDoBalde(ritmoPorMinuto);
}
