/**
 * Tarefa 4b.2: a varredura de tarefas dos spaces de selo, e os recortes que a
 * dash de status mostra. **Nada aqui escreve no ClickUp.**
 *
 * O porquê desta leitura existir — e de ela **emendar** o §11 do escopo, que
 * punha estado do ClickUp fora "nem por discussão" — é o ▲14 inteiro, com a
 * medição de 27/10/2026 que a autoriza. O que não se deduz do código:
 *
 * 1. **Uma varredura só, sem filtro de data por recorte.** O acervo da janela
 *    custa 6 requisições; uma consulta por janela custaria 12. Então se lê uma
 *    vez e as três janelas saem como **filtro local** — metade do custo e um
 *    único ponto de verdade. É o que faz todo controle da dash ser de graça.
 * 2. **O tipo do status é filtrado AQUI, não na tela.** `include_closed=false`
 *    exclui só o tipo `closed`: **tarefa em status de tipo `done` continua
 *    vindo**. Na janela medida eram 298 `done` de 579, e 289 tarefas prontas
 *    estavam sendo contadas como vencidas — a primeira rodada do ▲14 errou por
 *    2,8× por causa disso. Filtrar na tela deixaria o número de manchete à mercê
 *    de quem escreve a próxima view.
 * 3. **`custom` conta como em aberto**, por decisão de 27/10/2026. O `type` do
 *    ClickUp só marca `done` e `closed` como terminais, e um status customizado
 *    que na prática encerra o trabalho ("Publicado") fica no denominador. São 23%
 *    dele. O que sustenta a escolha é `statusesCustom`: a dash **lista** os que
 *    encontrou, com a contagem de cada, e o mapeamento posterior passa a ser
 *    leitura de tela em vez de investigação.
 * 4. **A janela é `[-30d, +30d]`, e é ela que dá validade de prazo à emenda.** A
 *    varredura fica limitada pelo **fluxo** (um mês de produção de template) e
 *    **não cresce com o histórico** — tirar o teto superior devolve o problema de
 *    volume do §11.1, porque aí o número vira o acervo histórico.
 * 5. **Teto de páginas com recusa que diz o que estreitar** (▲16). Acima dele a
 *    resposta não varre calado nem manda a pessoa para outro projeto: diz que o
 *    acervo passou do que o ▲14 mediu, e que isso pede medição nova e uma decisão
 *    sobre onde o acervo histórico mora.
 *
 * E a armadilha 4 vale aqui como em todo lugar: os limites de janela e de recorte
 * são **dias locais**, montados por componente (`new Date(ano, mês, dia)`), nunca
 * por aritmética de epoch. Tarefa que vence hoje não é tarefa vencida, e em UTC
 * o "hoje" de quem está em São Paulo começa três horas antes.
 */
import { ErroEsperado } from '../erros.ts';
import type { ClienteClickUp } from './client.ts';

/** O `type` de um status do ClickUp. `done` e `closed` são os terminais. */
export type TipoDeStatus = 'open' | 'custom' | 'done' | 'closed';

/** Os dois tipos que ficam **fora** do denominador (▲14). */
const TERMINAIS: readonly string[] = ['done', 'closed'];

/** A janela medida pelo ▲14: um mês para trás, um mês para frente. */
export const JANELA_PADRAO_DIAS = 30;

/** Quantas tarefas o ClickUp devolve por página em `/team/{id}/task`. */
export const POR_PAGINA = 100;

/**
 * O teto de páginas da varredura.
 *
 * A medição do ▲14 deu **6 páginas** nos spaces de selo com a janela de um mês.
 * Sete deixa uma página de folga e recusa na oitava — e a recusa é o que
 * transforma "o acervo cresceu" em pergunta com dono, em vez de uma dash que
 * fica lenta e ninguém sabe por quê.
 */
export const TETO_DE_PAGINAS = 7;

export interface Responsavel {
  readonly id: number;
  readonly nome: string;
  /**
   * O `username` do ClickUp, **quando ele vem** — e `undefined` quando a pessoa
   * não tem um utilizável.
   *
   * É campo separado do `nome` porque os dois têm públicos diferentes: `nome`
   * cai em `id 101` para a tela ter o que mostrar, e isso é inofensivo numa
   * contagem. Na menção da fase 4d não é: `@id 101` sai como comentário
   * publicado — irreversível, não existe `descobrar` — e não marca ninguém. Daí
   * a menção depender deste campo, e não do `nome`.
   */
  readonly username?: string | undefined;
}

/**
 * Uma pessoa que **pode** ser mencionada: tem `username`.
 *
 * O tipo existe para que o compilador — e não a revisão — garanta que nenhuma
 * menção é montada a partir do `nome` de queda.
 */
export type Mencionavel = Responsavel & { readonly username: string };

/** A pessoa tem `username` utilizável? É o que decide se dá para mencioná-la. */
export const ehMencionavel = (p: Responsavel): p is Mencionavel =>
  p.username !== undefined && p.username.trim() !== '';

/** Uma tarefa da janela, já com o tipo do status resolvido. */
export interface TarefaDoClickUp {
  readonly id: string;
  readonly nome: string;
  readonly spaceId: string;
  readonly lista: string;
  /**
   * O id da lista e o da pasta, que vêm na **mesma** resposta da varredura e
   * eram descartados antes da 4d (só `list.name` era lido). São o que permite o
   * recorte por `folder:` e por `list:` ser conferido aqui, sem requisição
   * nenhuma a mais — e o `folderId` vem vazio na lista que não está em pasta.
   */
  readonly listaId: string;
  readonly folderId: string;
  readonly status: string;
  readonly tipoDeStatus: TipoDeStatus;
  /** Sempre presente: a varredura pede janela de vencimento, e sem data não vem. */
  readonly venceEmMs: number;
  readonly ehSubtarefa: boolean;
  readonly responsaveis: readonly Responsavel[];
}

export interface ResultadoDaVarredura {
  /** Só as em aberto: `done` e `closed` saíram aqui (▲14). */
  readonly tarefas: readonly TarefaDoClickUp[];
  /** Quantas a varredura **leu** — 579 na medição, contra 275 em aberto. */
  readonly lidas: number;
  readonly terminais: number;
  readonly requisicoes: number;
  readonly paginas: number;
  /** O começo e o fim da janela, em ISO local, para a tela dizer o que leu. */
  readonly janela: { readonly de: string; readonly ate: string };
}

/**
 * O começo do dia **local** de um instante.
 *
 * Público desde a fase 4d: a seleção de vencidas (`cobranca.ts`) precisa do
 * mesmo começo de dia que a varredura usa para montar a janela. Duas versões
 * dele — uma aqui, outra lá — é como a janela e o corte passariam a discordar
 * por um dia sem ninguém notar.
 */
export function inicioDoDiaLocal(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * `n` dias depois do começo do dia local de `ms`, **por componente**.
 *
 * Somar `n * 86_400_000` daria o mesmo resultado no Brasil de hoje, que não tem
 * horário de verão desde 2019 — e deixaria de dar no dia em que ele voltar, ou
 * para quem rodar isto em outro fuso. É a armadilha 4 pelo caminho barato.
 */
export function diaLocalMais(ms: number, n: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
}

/** `2026-11-03`, no dia local — não o `toISOString()`, que é UTC. */
export function isoDoDiaLocal(ms: number): string {
  const d = new Date(ms);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const texto = (v: unknown, queda: string): string => (v === undefined || v === null ? queda : String(v));

/** O que interessa da resposta de `/team/{id}/task`. */
interface RespostaDeTarefas {
  readonly tasks?: readonly Record<string, unknown>[];
  readonly last_page?: unknown;
}

/**
 * A varredura paginada, com a janela de vencimento e o teto de páginas.
 *
 * Passa pelo cliente da 3a.1 — logo tem balde, retry e 429 de graça, e o
 * contador de requisições é o mesmo que a guarda de orçamento da 4b.5 lê.
 */
export async function varrerTarefas(opcoes: {
  readonly cliente: ClienteClickUp;
  readonly teamId: string;
  /** Os spaces dos selos, **vindos do cadastro** (4b.1) — nunca constantes aqui. */
  readonly spaceIds: readonly string[];
  /**
   * O recorte mais estreito da fase 4d: pastas (`project_ids[]`) e listas
   * (`list_ids[]`) do endpoint de tarefas filtradas. Os três convivem, e um
   * recorte **vazio nos três** é recusa, nunca "varre tudo".
   *
   * Eles vão na query **e** são conferidos aqui, sobre o `listaId`/`folderId`
   * que já vêm na resposta. A redundância é de propósito e custa zero
   * requisição: o filtro de servidor é o que economiza página, e o filtro local
   * é o que garante a frase do critério de aceite — `list:X` não cobra tarefa
   * de outra lista do mesmo space — mesmo que o endpoint ignore o parâmetro.
   */
  readonly projectIds?: readonly string[] | undefined;
  readonly listIds?: readonly string[] | undefined;
  readonly agoraMs: number;
  readonly janelaDias?: number;
  /** Explícito, nunca default silencioso: incluir ou não muda todos os números. */
  readonly subtarefas: boolean;
  readonly tetoDePaginas?: number;
  /**
   * O recorte **como quem chamou o pediu** (`list:789`), para a recusa do teto
   * de páginas falar dele. A dica padrão manda "menos spaces", que não ajuda
   * quem já pediu uma lista só.
   */
  readonly recortePedido?: string | undefined;
}): Promise<ResultadoDaVarredura> {
  const projectIds = opcoes.projectIds ?? [];
  const listIds = opcoes.listIds ?? [];
  if (opcoes.spaceIds.length === 0 && projectIds.length === 0 && listIds.length === 0) {
    throw new ErroEsperado(
      'não há nenhum space, pasta ou lista para varrer.',
      'O mapa selo → space vem do `space_padrao` de cada selo em `selos/selos.yaml` (4b.1); ' +
        'pasta e lista chegam pelo `destino` de quem chamou.',
    );
  }

  const janelaDias = opcoes.janelaDias ?? JANELA_PADRAO_DIAS;
  const teto = opcoes.tetoDePaginas ?? TETO_DE_PAGINAS;
  const hoje = inicioDoDiaLocal(opcoes.agoraMs);
  const de = diaLocalMais(hoje, -janelaDias);
  // O fim do último dia da janela: o começo do dia seguinte, menos 1 ms.
  const ate = diaLocalMais(hoje, janelaDias + 1) - 1;

  const antesDasRequisicoes = opcoes.cliente.requisicoes();
  const tarefas: TarefaDoClickUp[] = [];
  let lidas = 0;
  let terminais = 0;
  let paginas = 0;

  for (let pagina = 0; ; pagina += 1) {
    if (pagina >= teto) {
      throw new ErroEsperado(
        `a varredura passou de ${teto} páginas (${lidas} tarefas lidas) e foi interrompida.`,
        `O ▲14 mediu 6 páginas para ${recorteMedido(opcoes)} numa janela de ` +
          `${janelaDias} dias; este acervo é maior do que isso. O que estreitar, em ordem: ` +
          (opcoes.recortePedido === undefined
            ? 'menos spaces (passe `selos` com um ou dois), uma janela menor, ou `subtarefas: false`. '
            : `o recorte pedido foi \`${opcoes.recortePedido}\` — peça um mais estreito ` +
              '(uma pasta em vez do space, uma lista em vez da pasta), uma `janela_dias` menor ' +
              '(que é o que encurta a leitura — `corte` maior ALARGA a janela, porque ela é ' +
              '`corte` mais um mês), ou `subtarefas: false`. ') +
          'Ler o acervo inteiro não é caso de mais páginas: pede medição nova e uma decisão sobre ' +
          'onde o acervo histórico passa a morar, que é fase nova neste repo (▲16).',
      );
    }

    const resposta = await opcoes.cliente.get<RespostaDeTarefas>(
      caminhoDaVarredura({
        teamId: opcoes.teamId,
        spaceIds: opcoes.spaceIds,
        projectIds,
        listIds,
        de,
        ate,
        subtarefas: opcoes.subtarefas,
        pagina,
      }),
    );
    paginas += 1;

    const pagina_ = resposta.tasks ?? [];
    lidas += pagina_.length;
    for (const crua of pagina_) {
      const tarefa = comoTarefa(crua);
      if (tarefa === undefined) continue;
      // O recorte conferido aqui, e não só na query: ver `projectIds` acima.
      // Fora do recorte a tarefa não é "terminal" nem lida para contagem de
      // recorte — ela simplesmente não é desta chamada.
      if (listIds.length > 0 && !listIds.includes(tarefa.listaId)) continue;
      if (projectIds.length > 0 && !projectIds.includes(tarefa.folderId)) continue;
      if (TERMINAIS.includes(tarefa.tipoDeStatus)) {
        terminais += 1;
        continue;
      }
      tarefas.push(tarefa);
    }

    // A última página é detectada por `last_page`, **não** por `length < 100`:
    // 100 na última página faria a contagem por tamanho pedir uma página a mais,
    // e um endpoint que não mandasse o campo viraria laço infinito. Então:
    // `last_page` diferente de `false` encerra, e página vazia também.
    if (resposta.last_page !== false || pagina_.length === 0) break;
  }

  return {
    tarefas,
    lidas,
    terminais,
    requisicoes: opcoes.cliente.requisicoes() - antesDasRequisicoes,
    paginas,
    janela: { de: isoDoDiaLocal(de), ate: isoDoDiaLocal(ate) },
  };
}

/**
 * O recorte **medido**, em palavras, para a recusa do teto de páginas.
 *
 * Existe porque a frase dizia `${spaceIds.length} space(s)` incondicionalmente,
 * e os recortes por pasta e por lista da 4d passam `spaceIds: []`: bater no teto
 * com `destino: 'list:777'` imprimia "6 páginas para 0 space(s)", que se lê como
 * defeito na própria mensagem que deveria explicar a recusa.
 */
function recorteMedido(opcoes: {
  readonly spaceIds: readonly string[];
  readonly projectIds?: readonly string[] | undefined;
  readonly listIds?: readonly string[] | undefined;
}): string {
  const partes: string[] = [];
  if (opcoes.spaceIds.length > 0) partes.push(`${opcoes.spaceIds.length} space(s)`);
  if ((opcoes.projectIds ?? []).length > 0) partes.push(`${(opcoes.projectIds ?? []).length} pasta(s)`);
  if ((opcoes.listIds ?? []).length > 0) partes.push(`${(opcoes.listIds ?? []).length} lista(s)`);
  return partes.join(' e ');
}

/**
 * O caminho da varredura, com a query montada à mão.
 *
 * `space_ids[]` é **repetível** — é o que faz quatro spaces custarem o mesmo que
 * um (P8b.2) — e o `Parametros` do cliente é um mapa, que não repete chave. Daí a
 * query vir pronta no caminho: o cliente concatena o resto com `&` e o ponto
 * único de saída continua sendo um só.
 */
export function caminhoDaVarredura(opcoes: {
  readonly teamId: string;
  readonly spaceIds: readonly string[];
  /** Pastas e listas, repetíveis como `space_ids[]` e opcionais como ele. */
  readonly projectIds?: readonly string[] | undefined;
  readonly listIds?: readonly string[] | undefined;
  readonly de: number;
  readonly ate: number;
  readonly subtarefas: boolean;
  readonly pagina: number;
}): string {
  const busca = new URLSearchParams();
  for (const id of opcoes.spaceIds) busca.append('space_ids[]', id);
  // `project_ids[]` é a pasta: o endpoint ainda chama pasta de "project", nome
  // que a interface do ClickUp abandonou. Fica o nome do campo, que é de fora.
  for (const id of opcoes.projectIds ?? []) busca.append('project_ids[]', id);
  for (const id of opcoes.listIds ?? []) busca.append('list_ids[]', id);
  // `due_date_gt`/`due_date_lt` são exclusivos: um ms para fora de cada lado.
  busca.set('due_date_gt', String(opcoes.de - 1));
  busca.set('due_date_lt', String(opcoes.ate + 1));
  // Exclui o tipo `closed` — e **só** ele, que é o defeito que o ▲14 achou.
  busca.set('include_closed', 'false');
  busca.set('archived', 'false');
  // Explícito nos dois sentidos: a tela diz qual dos dois está mostrando.
  busca.set('subtasks', String(opcoes.subtarefas));
  busca.set('order_by', 'due_date');
  busca.set('page', String(opcoes.pagina));
  return `/team/${opcoes.teamId}/task?${busca.toString()}`;
}

/** Uma tarefa crua da API; `undefined` quando ela não tem o mínimo utilizável. */
function comoTarefa(crua: Record<string, unknown>): TarefaDoClickUp | undefined {
  const id = texto(crua['id'], '');
  const due = crua['due_date'];
  const venceEmMs = due === undefined || due === null ? NaN : Number(due);
  if (!id || !Number.isFinite(venceEmMs)) return undefined;

  const status = (crua['status'] ?? {}) as Record<string, unknown>;
  const space = (crua['space'] ?? {}) as Record<string, unknown>;
  const lista = (crua['list'] ?? {}) as Record<string, unknown>;
  const pasta = (crua['folder'] ?? {}) as Record<string, unknown>;
  const responsaveis: Responsavel[] = [];
  for (const bruto of (crua['assignees'] ?? []) as readonly Record<string, unknown>[]) {
    const idDaPessoa = Number(bruto['id']);
    if (!Number.isFinite(idDaPessoa)) continue;
    // Vazio conta como ausente: `@` sozinho não marca ninguém, e `''` passaria
    // por um teste de `undefined`.
    const cru = texto(bruto['username'], '').trim();
    const username = cru === '' ? undefined : cru;
    responsaveis.push({
      id: idDaPessoa,
      nome: username ?? `id ${idDaPessoa}`,
      ...(username === undefined ? {} : { username }),
    });
  }

  return {
    id,
    nome: texto(crua['name'], id),
    spaceId: texto(space['id'], ''),
    lista: texto(lista['name'], '(sem lista)'),
    listaId: texto(lista['id'], ''),
    folderId: texto(pasta['id'], ''),
    status: texto(status['status'], '(sem status)'),
    tipoDeStatus: tipoDeStatus(status['type']),
    venceEmMs,
    // `parent` preenchido é subtarefa. O campo vem `null` nas de topo.
    ehSubtarefa: crua['parent'] !== undefined && crua['parent'] !== null,
    responsaveis,
  };
}

/** Tipo desconhecido vira `custom`: ele conta como em aberto, que é o lado seguro. */
function tipoDeStatus(bruto: unknown): TipoDeStatus {
  const t = texto(bruto, '').toLowerCase();
  if (t === 'open' || t === 'custom' || t === 'done' || t === 'closed') return t;
  return 'custom';
}

export interface Contagem {
  /**
   * O denominador: tem data de vencimento **e** status de tipo diferente de
   * `done`/`closed`. **Não** se chama "total" de propósito (▲14): numa tela,
   * "total" é lido como *todas as tarefas*, e tarefa sem data de vencimento é
   * invisível para esta varredura inteira, por pedido.
   */
  readonly emAberto: number;
  readonly vencidas: number;
  readonly estaSemana: number;
  readonly proximos30: number;
}

export interface Celula extends Contagem {
  /** O slug do selo, pelo `space.id` da tarefa. */
  readonly selo: string;
  /** O id da pessoa; `undefined` é **sem responsável**, que é um quarto da conta. */
  readonly pessoa: number | undefined;
}

export interface ContagemDeSelo extends Contagem {
  readonly selo: string;
  readonly nome: string;
  readonly spaceId: string;
}

export interface LinhaDeDetalhe {
  readonly nome: string;
  readonly selo: string;
  readonly lista: string;
  readonly status: string;
  readonly vence: string;
  readonly ehSubtarefa: boolean;
  readonly pessoas: readonly string[];
}

export interface Resumo {
  readonly hoje: string;
  readonly janelaDias: number;
  readonly subtarefas: boolean;
  readonly selos: readonly ContagemDeSelo[];
  readonly totais: Contagem;
  /** As órfãs, que a tela mostra **ao lado dos gráficos** e não em nota de pé. */
  readonly semResponsavel: Contagem;
  readonly pessoas: readonly Responsavel[];
  /**
   * O cubo selo × pessoa, que é o que faz **todo** filtro da dash ser local
   * (zero requisição depois da resposta inicial, ▲14). `pessoa: undefined` é a
   * célula das órfãs daquele selo.
   *
   * A soma das células **não fecha** com `totais`, e está certo assim: tarefa com
   * dois responsáveis entra em duas, e tarefa sem responsável em nenhuma pessoa.
   */
  readonly celulas: readonly Celula[];
  /** Os status de tipo `custom` que apareceram, com a contagem — §P8b.1, achado 3. */
  readonly statusesCustom: readonly {
    readonly status: string;
    readonly selo: string;
    readonly quantas: number;
  }[];
  /** As mais atrasadas, **limitadas**: as 571 cruas não cruzam a fronteira (4b.3). */
  readonly detalhe: readonly LinhaDeDetalhe[];
}

/** Quantas linhas de detalhe saem na resposta. */
export const DETALHE_PADRAO = 20;

/**
 * Os recortes, calculados **na memória** a partir da varredura única.
 *
 * Os quatro saem juntos porque é isso que torna o seletor de janela da dash
 * gratuito: trocar de 7 para 30 dias é escolher outro campo do mesmo objeto, e
 * não uma consulta nova (▲14, consequência 2).
 */
export function resumirTarefas(opcoes: {
  readonly tarefas: readonly TarefaDoClickUp[];
  readonly agoraMs: number;
  readonly janelaDias?: number;
  readonly subtarefas: boolean;
  /** `space.id` → selo, vindo do cadastro. */
  readonly selosPorSpace: ReadonlyMap<string, { readonly slug: string; readonly nome: string }>;
  readonly detalhe?: number;
}): Resumo {
  const janelaDias = opcoes.janelaDias ?? JANELA_PADRAO_DIAS;
  const hoje = inicioDoDiaLocal(opcoes.agoraMs);
  const umaSemana = diaLocalMais(hoje, 7);
  const fimDaJanela = diaLocalMais(hoje, janelaDias + 1) - 1;

  const porSelo = new Map<string, Contador>();
  const porCelula = new Map<string, Contador>();
  const nomesDePessoa = new Map<number, string>();
  const custom = new Map<string, number>();
  const totais = contador();
  const orfas = contador();

  for (const t of opcoes.tarefas) {
    const selo = opcoes.selosPorSpace.get(t.spaceId);
    const slug = selo?.slug ?? `space:${t.spaceId}`;
    const recorte = {
      vencida: t.venceEmMs < hoje,
      estaSemana: t.venceEmMs >= hoje && t.venceEmMs < umaSemana,
      proximos30: t.venceEmMs >= hoje && t.venceEmMs <= fimDaJanela,
    };

    somar(totais, recorte);
    somar(pegar(porSelo, slug), recorte);
    if (t.tipoDeStatus === 'custom') {
      const chave = `${slug} ${t.status}`;
      custom.set(chave, (custom.get(chave) ?? 0) + 1);
    }

    if (t.responsaveis.length === 0) {
      somar(orfas, recorte);
      somar(pegar(porCelula, `${slug} `), recorte);
      continue;
    }
    for (const p of t.responsaveis) {
      nomesDePessoa.set(p.id, p.nome);
      somar(pegar(porCelula, `${slug} ${p.id}`), recorte);
    }
  }

  const selos: ContagemDeSelo[] = [];
  for (const [spaceId, selo] of opcoes.selosPorSpace) {
    selos.push({
      selo: selo.slug,
      nome: selo.nome,
      spaceId,
      ...comoContagem(porSelo.get(selo.slug) ?? contador()),
    });
  }
  // Space que veio na varredura e não está no cadastro: aparece, porque silêncio
  // aqui pareceria perda de dado.
  for (const [slug, c] of porSelo) {
    if (selos.some((s) => s.selo === slug)) continue;
    selos.push({ selo: slug, nome: slug, spaceId: slug.replace('space:', ''), ...comoContagem(c) });
  }
  selos.sort((a, b) => b.vencidas - a.vencidas || a.selo.localeCompare(b.selo));

  const celulas: Celula[] = [];
  for (const [chave, c] of porCelula) {
    const [slug = '', pessoa = ''] = chave.split(' ');
    celulas.push({
      selo: slug,
      pessoa: pessoa === '' ? undefined : Number(pessoa),
      ...comoContagem(c),
    });
  }

  const pessoas = [...nomesDePessoa]
    .map(([id, nome]) => ({ id, nome }))
    .sort((a, b) => a.nome.localeCompare(b.nome));

  const statusesCustom = [...custom]
    .map(([chave, quantas]) => {
      const [selo = '', status = ''] = chave.split(' ');
      return { selo, status, quantas };
    })
    .sort((a, b) => b.quantas - a.quantas || a.status.localeCompare(b.status));

  const detalhe = [...opcoes.tarefas]
    .sort((a, b) => a.venceEmMs - b.venceEmMs)
    .slice(0, opcoes.detalhe ?? DETALHE_PADRAO)
    .map((t) => ({
      nome: t.nome,
      selo: opcoes.selosPorSpace.get(t.spaceId)?.slug ?? `space:${t.spaceId}`,
      lista: t.lista,
      status: t.status,
      vence: isoDoDiaLocal(t.venceEmMs),
      ehSubtarefa: t.ehSubtarefa,
      pessoas: t.responsaveis.map((p) => p.nome),
    }));

  return {
    hoje: isoDoDiaLocal(hoje),
    janelaDias,
    subtarefas: opcoes.subtarefas,
    selos,
    totais: comoContagem(totais),
    semResponsavel: comoContagem(orfas),
    pessoas,
    celulas,
    statusesCustom,
    detalhe,
  };
}

interface Contador {
  emAberto: number;
  vencidas: number;
  estaSemana: number;
  proximos30: number;
}

const contador = (): Contador => ({ emAberto: 0, vencidas: 0, estaSemana: 0, proximos30: 0 });

function pegar(mapa: Map<string, Contador>, chave: string): Contador {
  const atual = mapa.get(chave);
  if (atual !== undefined) return atual;
  const novo = contador();
  mapa.set(chave, novo);
  return novo;
}

function somar(
  c: Contador,
  recorte: { readonly vencida: boolean; readonly estaSemana: boolean; readonly proximos30: boolean },
): void {
  c.emAberto += 1;
  if (recorte.vencida) c.vencidas += 1;
  if (recorte.estaSemana) c.estaSemana += 1;
  if (recorte.proximos30) c.proximos30 += 1;
}

const comoContagem = (c: Contador): Contagem => ({
  emAberto: c.emAberto,
  vencidas: c.vencidas,
  estaSemana: c.estaSemana,
  proximos30: c.proximos30,
});
