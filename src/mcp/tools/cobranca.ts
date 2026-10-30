/**
 * Fase 4d: `planejar_cobranca` e `cobrar` — **a primeira coisa deste produto
 * que age sobre o que leu.**
 *
 * A 4b autorizou ler estado do ClickUp (▲14); isto escreve com base no lido, e
 * por isso emenda o §11 outra vez (▲18). O que sai é um comentário por tarefa
 * vencida, mencionando quem a tem: `@nome, essa tarefa já foi concluída?`.
 *
 * **O risco desta ferramenta não é técnico, é social.** Tecnicamente é um `POST`
 * por tarefa. Socialmente, uma rodada mal calibrada manda dezenas de
 * notificações para a equipe e **não tem desfazer** — não existe `descobrar`, e
 * comentário publicado não volta. Tudo o que parece cerimônia aqui vem disso:
 *
 * 1. **Duas ferramentas, como `planejar`/`aplicar`.** A de leitura é leitura, e
 *    a que escreve é inconfundível no nome. `cobrar` exige `confirmar` **e** o
 *    `plan_hash` da prévia, pelo motivo de 29/10/2026: num host, quem monta os
 *    argumentos é o modelo, e `confirmar: true` na primeira chamada é escrita
 *    que **ninguém viu**.
 * 2. **Não existe chamada ampla por omissão.** Sem `destino` e sem `selo` é
 *    **recusa**, não "todos os selos": numa ferramenta que notifica gente,
 *    "tudo" não é default. Os dois juntos também recusa — o recorte é um.
 * 3. **Teto de UMA cobrança por tarefa, para sempre.** Uma tarefa continua
 *    atrasada depois de cobrada, e a ferramenta não insiste. Isso é o que
 *    dispensa qualquer conta de "quando recobrar": a deduplicação é um `EXISTS`
 *    por `task_id` em `cobrancas`. E `incerto` **consome** o teto junto com
 *    `ok` — comentário que talvez saiu é pergunta que talvez chegou.
 * 4. **`max_cobrancas` é recusa, não corte.** Acima do teto a resposta diz
 *    quantas casaram e como estreitar. Cortar nas 25 primeiras em silêncio é a
 *    ferramenta decidindo quem não é cobrado.
 * 5. **Sem app nesta fase.** O `comoTexto` é o contrato (§3.4), e view é por
 *    forma de saída: uma view nova só se paga quando há **botão** para puxá-la,
 *    que foi a lição da 4c.
 *
 * E dois limites escritos de propósito, porque nenhum deles se conserta daqui:
 *
 * - **O registro é local.** Cobrança feita por um humano na mão, ou de outro
 *   clone deste repo, não aparece em `cobrancas` — o banco é local e o cadastro
 *   só é comum depois do `git pull` (B1). É o que `conferir_no_clickup` compra,
 *   a uma requisição por candidata, e é por isso que ele não é o padrão.
 * - **Duas chamadas de `cobrar` ao mesmo tempo correm**: as duas leem o registro
 *   vazio e as duas postam. `recusarSeHaExecucaoAtiva` não cobre isto (cobrança
 *   não abre linha em `execucoes`, logo não há trava, e a trava do §8.6 pede um
 *   `execucao_id`). O que limita o dano é `max_cobrancas`, e a duplicata fica
 *   **visível** em `cobrancas`.
 */
import { z } from 'zod';
import {
  type Candidata,
  CORTE_MAXIMO_DIAS,
  CORTE_PADRAO_DIAS,
  hashDaCobranca,
  selecionarVencidas,
} from '../../core/clickup/cobranca.ts';
import { postarComentario } from '../../core/clickup/comentarios.ts';
import { isoDoDiaLocal, JANELA_PADRAO_DIAS, varrerTarefas } from '../../core/clickup/tarefas.ts';
import { ErroEsperado } from '../../core/erros.ts';
import { comoDuracao } from '../../core/plano/custo.ts';
import { exigirDestinoPermitido } from '../../core/plano/destino.ts';
import { jaCobrada, registrarCobranca } from '../../core/registro.ts';
import { lerSelos } from '../../core/selos/arquivo.ts';
import { ONDE_POR_O_TOKEN } from '../../lib/config.ts';
import { type Contexto, idDoWorkspace, recusarSeHaExecucaoAtiva } from './consultar_status.ts';

/**
 * Quantas cobranças uma rodada aceita antes de **recusar**.
 *
 * Não é limite técnico: 25 comentários custam 25 requisições, que o balde
 * absorve. É limite social — acima disso a rodada deixou de ser "cobrar as
 * atrasadas" e virou notificação em massa, que é o que não tem desfazer.
 */
export const MAX_COBRANCAS_PADRAO = 25;

/**
 * O teto da janela de leitura, em dias.
 *
 * É o maior `corte` aceito mais o mês do ▲14 — a janela padrão de um `corte`
 * no teto. Não é limite de API: ler mais para trás do que isso é varrer o acervo
 * histórico, que é a fase do ▲16, e o que recusa antes disso é o teto de
 * páginas da varredura.
 */
export const JANELA_MAXIMA_DIAS = CORTE_MAXIMO_DIAS + JANELA_PADRAO_DIAS;

/** A entrada comum às duas ferramentas. `cobrar` acrescenta duas. */
export const ENTRADA_COBRANCA = {
  destino: z
    .string()
    .optional()
    .describe(
      'Onde cobrar: `space:<id>`, `folder:<id>` (varrem tudo dentro) ou `list:<id>` (só as tarefas ' +
        'daquela lista). Conferido contra a allowlist de escrita, que é literal: `space:X` liberado ' +
        'NÃO autoriza `list:Y` dentro de X. Exatamente um entre `destino` e `selo`.',
    ),
  selo: z
    .string()
    .optional()
    .describe(
      'O selo, por slug ou por nome: cobra no `space_padrao` dele, que vem do cadastro em git. ' +
        'Exatamente um entre `destino` e `selo` — sem nenhum dos dois a chamada é RECUSADA, porque ' +
        'numa ferramenta que notifica gente "tudo" não é padrão.',
    ),
  corte: z
    .number()
    .int()
    .min(0)
    .max(CORTE_MAXIMO_DIAS)
    .optional()
    .describe(
      `Quantos dias vencida antes de cobrar, e o limite é ESTRITO: "há MAIS de \`corte\` dias". ` +
        `Padrão: ${CORTE_PADRAO_DIAS} — cobra tudo o que já venceu, e o que vence hoje não entra. ` +
        '`corte: 15` quer dizer 16 dias ou mais. A janela de leitura é `corte` mais ' +
        `${JANELA_PADRAO_DIAS} dias, então um corte maior lê MAIS para trás; acima de ` +
        `${CORTE_MAXIMO_DIAS} é recusado.`,
    ),
  janela_dias: z
    .number()
    .int()
    .min(1)
    .max(JANELA_MAXIMA_DIAS)
    .optional()
    .describe(
      'Quantos dias para trás a LEITURA varre — diferente do `corte`, que decide quem é cobrada ' +
        `dentro do que foi lido. Padrão: \`corte\` + ${JANELA_PADRAO_DIAS}. Tarefa vencida há mais ` +
        'dias do que a janela não é lida, então não é cobrada: alargue aqui para alcançar o ' +
        `atrasado antigo. Precisa ser MAIOR que o \`corte\` — igual não sobra nada. Teto: ${JANELA_MAXIMA_DIAS}.`,
    ),
  subtarefas: z
    .boolean()
    .optional()
    .describe(
      'Cobrar subtarefas também. Padrão: false — um template deste repo gera até 125 nós, e uma ' +
        'rodada com subtarefas ligadas vira enxurrada de notificação.',
    ),
  max_cobrancas: z
    .number()
    .int()
    .positive()
    .optional()
    .describe(
      `Teto da rodada. Padrão: ${MAX_COBRANCAS_PADRAO}. Acima dele a chamada RECUSA dizendo quantas ` +
        'casaram e como estreitar — nunca corta as primeiras em silêncio.',
    ),
  conferir_no_clickup: z
    .boolean()
    .optional()
    .describe(
      'Depois de comentar, confere no ClickUp — a UMA requisição por cobrança — se a menção ' +
        'resolveu de verdade, em vez de ter virado texto comum. Padrão: false, porque o custo é por ' +
        'tarefa e não há endpoint em lote. NÃO olha cobrança feita fora deste repo: a prévia não ' +
        'gasta requisição nenhuma com isto, e o registro de puladas continua sendo local.',
    ),
};

export const ENTRADA_COBRAR = {
  ...ENTRADA_COBRANCA,
  confirmar: z
    .boolean()
    .describe(
      'Obrigatório, e exige o `plan_hash` de um `planejar_cobranca` anterior. Com `false` esta ' +
        'ferramenta não escreve nada — e aí o certo é chamar `planejar_cobranca`. NÃO decida isto ' +
        'por conta própria: comentário publicado não volta, e quem confirma é a pessoa.',
    ),
  plan_hash: z
    .string()
    .optional()
    .describe(
      'O hash devolvido por `planejar_cobranca`. **Obrigatório com `confirmar: true`**: sem ele, ou ' +
        'diferente, a chamada é recusada. É o que garante que quem vai ser cobrado é quem foi lido.',
    ),
};

const PULADA = z.object({ task_id: z.string(), nome: z.string(), motivo: z.string() });

const CANDIDATA = z.object({
  task_id: z.string(),
  nome: z.string(),
  selo: z.string(),
  lista: z.string(),
  status: z.string(),
  dias_vencida: z.number(),
  vence_em: z.string(),
  /** Os nomes como o ClickUp os mostra: é o `username` da varredura que vai no `@`. */
  pessoas: z.array(z.string()),
  /** Presente só depois de cobrar: o estado do §8.8, e o que a menção fez. */
  cobrada_em: z.string().optional(),
  estado: z.enum(['ok', 'erro', 'incerto']).optional(),
  comment_id: z.string().optional(),
  mencao_resolvida: z.boolean().optional(),
  erro: z.string().optional(),
});

export const SAIDA_PLANEJAR_COBRANCA = z.object({
  plan_hash: z.string(),
  /** O recorte como foi resolvido: `space:123`, `folder:456` ou `list:789`. */
  recorte: z.string(),
  selo: z.string().optional(),
  corte_dias: z.number(),
  janela_dias: z.number(),
  total_de_candidatas: z.number(),
  cobradas: z.number(),
  aplicou: z.boolean(),
  /** As que casaram o corte e **não** vão ser cobradas, com o motivo e a data. */
  puladas: z.array(PULADA),
  candidatas: z.array(CANDIDATA),
  /** O custo da ESCRITA, dito antes de qualquer ficha gasta (§8.2). */
  custo: z.object({
    requisicoes: z.number(),
    estimativa: z.string(),
    segundos: z.number(),
    teto_por_minuto: z.number(),
  }),
  /** O que a leitura custou: páginas varridas e requisições gastas nela. */
  lidas: z.number(),
  paginas: z.number(),
  requisicoes_da_leitura: z.number(),
  /**
   * A menção foi conferida contra o ClickUp? Com `false`, o texto diz "menção
   * não conferida" — nunca "cobrado" sem base.
   */
  mencao_conferida: z.boolean(),
});

export type SaidaDeCobranca = z.infer<typeof SAIDA_PLANEJAR_COBRANCA>;

export interface ArgumentosDeCobranca {
  readonly destino?: string | undefined;
  readonly selo?: string | undefined;
  readonly corte?: number | undefined;
  readonly janela_dias?: number | undefined;
  readonly subtarefas?: boolean | undefined;
  readonly max_cobrancas?: number | undefined;
  readonly conferir_no_clickup?: boolean | undefined;
  readonly confirmar?: boolean | undefined;
  readonly plan_hash?: string | undefined;
}

export async function cobranca(c: Contexto, args: ArgumentosDeCobranca): Promise<SaidaDeCobranca> {
  // A ordem é a do `planejarAvulso`, e cada passo é mais barato que o seguinte:
  // o recorte (que não toca em nada), a allowlist, o token, a trava — e só então
  // a primeira requisição.
  const recorte = resolverRecorte(c, args);

  if (!c.cliente || !c.tokenFp) {
    throw new ErroEsperado('para ler as tarefas vencidas é preciso um token.', ONDE_POR_O_TOKEN);
  }
  recusarSeHaExecucaoAtiva(c);

  const corte = args.corte ?? CORTE_PADRAO_DIAS;
  if (corte > CORTE_MAXIMO_DIAS) {
    throw new ErroEsperado(
      `um corte de ${corte} dias passa do teto de ${CORTE_MAXIMO_DIAS}.`,
      'Acima disso "cobrar o que está atrasado" vira varrer o acervo histórico, que é leitura de ' +
        'outro tamanho e decisão de outra fase (▲16). Para o acervo antigo, use a dash de status.',
    );
  }
  // **A janela da leitura sai do que se quer LER, e o `corte` só decide quem é
  // cobrada dentro do lido.** A primeira versão desta linha era
  // `Math.max(JANELA_PADRAO_DIAS, corte)`, e isso punha o piso da leitura
  // exatamente no corte da seleção: a varredura pede `due_date_gt` no começo da
  // janela e a seleção quer `venceEmMs` **antes** do limite, então com
  // `corte >= 30` as duas condições viravam mutuamente exclusivas e a resposta
  // dava **zero candidatas**, qualquer que fosse o acervo.
  //
  // A relação certa é a outra: corte **menor** quer janela **maior** (com
  // `corte: 0` o que interessa é tudo o que já venceu). Daí a janela ser `corte`
  // mais o mês do ▲14, com `janela_dias` para quem precisa alcançar atrasado mais
  // antigo — e a resposta **dizendo** o que a janela não alcançou, em vez de
  // deixar isso em silêncio, que é o modo de falha que o ▲14 já pagou uma vez.
  const janelaDias = args.janela_dias ?? corte + JANELA_PADRAO_DIAS;
  if (janelaDias <= corte) {
    throw new ErroEsperado(
      `uma janela de ${janelaDias} dias não alcança nada vencido há mais de ${corte} dias.`,
      'A leitura varre a janela e a seleção pega o que venceu **antes** do corte: janela menor ou ' +
        'igual ao corte devolve zero candidatas sempre, em vez de recusar. Passe ' +
        `\`janela_dias\` maior que ${corte} (o padrão para este corte seria ` +
        `${corte + JANELA_PADRAO_DIAS}), ou baixe o \`corte\`.`,
    );
  }
  const subtarefas = args.subtarefas ?? false;
  const max = args.max_cobrancas ?? MAX_COBRANCAS_PADRAO;
  const conferir = args.conferir_no_clickup ?? false;
  const agoraMs = c.agoraMs ?? Date.now();

  const antes = c.cliente.requisicoes();
  const teamId = await idDoWorkspace(c, c.cliente);
  const varredura = await varrerTarefas({
    cliente: c.cliente,
    teamId,
    spaceIds: recorte.spaceIds,
    projectIds: recorte.projectIds,
    listIds: recorte.listIds,
    agoraMs,
    janelaDias,
    subtarefas,
    recortePedido: recorte.rotulo,
  });

  const selecao = selecionarVencidas({
    tarefas: varredura.tarefas,
    agoraMs,
    corteDias: corte,
    subtarefas,
  });

  // O teto de uma por tarefa, contra o registro local.
  const puladas: z.infer<typeof PULADA>[] = [];
  const aCobrar: Candidata[] = [];
  // Quem não tem `username` não é mencionável, e a tarefa em que ninguém é aparece
  // **como pulada**: `@id 101` seria comentário publicado que não marca ninguém, e
  // o conserto é no cadastro da pessoa no ClickUp, não aqui.
  for (const semMencao of selecao.semMencao) {
    puladas.push({
      task_id: semMencao.taskId,
      nome: semMencao.nome,
      motivo:
        'nenhum responsável dela tem `username` no ClickUp, e a menção desta fase marca por ' +
        'texto: `@id 101` sairia como comentário que não marca ninguém',
    });
  }
  for (const candidata of selecao.candidatas) {
    const antiga = jaCobrada(c.db, candidata.taskId);
    if (antiga === undefined) {
      aCobrar.push(candidata);
      continue;
    }
    puladas.push({
      task_id: candidata.taskId,
      nome: candidata.nome,
      motivo:
        `já cobrada em ${antiga.at.slice(0, 10)}` +
        (antiga.estado === 'incerto'
          ? ' (o comentário ficou `incerto`: pode ter sido publicado, e por isso conta)'
          : ''),
    });
  }

  if (aCobrar.length > max) {
    throw new ErroEsperado(
      `${aCobrar.length} tarefas casaram o corte de ${corte} dias em ${recorte.rotulo}, e o teto ` +
        `desta rodada é ${max}.`,
      'Isto é recusa, e não corte nas primeiras: cortar em silêncio seria a ferramenta decidindo ' +
        'quem não é cobrado. O que estreitar, em ordem: um recorte menor (uma lista em vez do ' +
        `space), um \`corte\` maior (só as mais atrasadas), ou \`max_cobrancas: ${aCobrar.length}\` ` +
        'se a intenção é mesmo cobrar todas — nesse caso leia a lista antes, porque são ' +
        `${aCobrar.length} notificações sem desfazer.`,
    );
  }

  const hashDeAgora = hashDaCobranca(aCobrar, c.tokenFp);

  // As duas recusas de hash, na ordem do `avulso`: quem chamou com
  // `confirmar: true` e sem hash não errou o hash — pulou a revisão, e a frase
  // tem de dizer isso.
  if (args.confirmar === true && args.plan_hash === undefined) {
    throw new ErroEsperado(
      'esta chamada COMENTA em tarefa de outras pessoas, e `confirmar: true` exige o `plan_hash`.',
      'Rode `planejar_cobranca` com os mesmos argumentos primeiro: ela devolve a lista — tarefa, ' +
        'selo, lista, há quantos dias venceu e quem seria mencionado — mais o `plan_hash`. Mostre ' +
        'isso para a pessoa, e repita só depois que ELA pedir. Comentário publicado não volta: não ' +
        'há `descobrar` neste produto.',
    );
  }
  if (args.plan_hash !== undefined && args.plan_hash !== hashDeAgora) {
    throw new ErroEsperado(
      'o `plan_hash` não corresponde à lista de agora.',
      'Alguma coisa mudou entre as duas chamadas: alguém concluiu ou reagendou uma tarefa, trocou ' +
        'de responsável, uma delas já foi cobrada — ou o token é outro. Rode `planejar_cobranca` de ' +
        'novo, leia a lista, e use o hash novo.',
    );
  }

  const rotuloDoSelo = rotulosDeSelo(c);
  const requisicoesDaEscrita = aCobrar.length * (conferir ? 2 : 1);
  const segundos = Math.ceil((requisicoesDaEscrita / c.ambiente.ritmoPorMinuto) * 60);

  const base: SaidaDeCobranca = {
    plan_hash: hashDeAgora,
    recorte: recorte.rotulo,
    ...(recorte.selo === undefined ? {} : { selo: recorte.selo }),
    corte_dias: corte,
    janela_dias: janelaDias,
    total_de_candidatas: aCobrar.length,
    cobradas: 0,
    aplicou: false,
    puladas,
    candidatas: aCobrar.map((x) => comoCandidata(x, rotuloDoSelo)),
    custo: {
      requisicoes: requisicoesDaEscrita,
      estimativa: comoDuracao(segundos),
      segundos,
      teto_por_minuto: c.ambiente.ritmoPorMinuto,
    },
    lidas: varredura.lidas,
    paginas: varredura.paginas,
    requisicoes_da_leitura: c.cliente.requisicoes() - antes,
    mencao_conferida: conferir,
  };

  if (args.confirmar !== true) return base;

  // Uma por vez, de propósito: o balde é por token, e o que interessa aqui não é
  // velocidade — é que cada linha de `cobrancas` seja gravada **antes** da
  // próxima tentativa, para que uma queda no meio não devolva à fila as tarefas
  // que já receberam o comentário.
  const feitas: z.infer<typeof CANDIDATA>[] = [];
  let cobradas = 0;
  for (const candidata of aCobrar) {
    const r = await postarComentario({
      cliente: c.cliente,
      taskId: candidata.taskId,
      pessoas: candidata.pessoas,
      conferir,
    });
    const venceuEm = isoDoDiaLocal(candidata.venceEmMs);
    registrarCobranca(c.db, {
      taskId: candidata.taskId,
      spaceId: candidata.spaceId,
      selo: rotuloDoSelo(candidata.spaceId),
      pessoas: candidata.pessoas.map((p) => p.id),
      venceuEm,
      diasVencida: candidata.diasVencida,
      estado: r.estado,
      commentId: r.commentId,
      http: r.http,
      mencaoResolvida: r.mencaoResolvida,
      erro: r.erro,
      tokenFp: c.tokenFp,
    });
    if (r.estado === 'ok') cobradas += 1;
    feitas.push({
      ...comoCandidata(candidata, rotuloDoSelo),
      cobrada_em: isoDoDiaLocal(agoraMs),
      estado: r.estado,
      ...(r.commentId === undefined ? {} : { comment_id: r.commentId }),
      ...(r.mencaoResolvida === undefined ? {} : { mencao_resolvida: r.mencaoResolvida }),
      ...(r.erro === undefined ? {} : { erro: r.erro }),
    });
  }

  return { ...base, aplicou: true, cobradas, candidatas: feitas };
}

interface Recorte {
  readonly rotulo: string;
  readonly spaceIds: readonly string[];
  readonly projectIds: readonly string[];
  readonly listIds: readonly string[];
  readonly selo: string | undefined;
}

/**
 * `destino` **ou** `selo`, exatamente um — e o resultado passa pela allowlist de
 * escrita nos dois caminhos.
 *
 * A allowlist é a que já existe, com o casamento literal da 4c: `space:X`
 * liberado **não** autoriza `list:Y` dentro de `X`. A ideia de inventar aqui uma
 * regra "exige o space da tarefa" ficou descartada — ela só existia porque o
 * desenho da issue não tinha `destino` na entrada. E a prévia passa pela mesma
 * recusa que a escrita, de propósito: prévia que lista o que `cobrar` vai negar
 * é prévia que promete o que não cumpre.
 */
function resolverRecorte(c: Contexto, args: ArgumentosDeCobranca): Recorte {
  const temDestino = args.destino !== undefined && args.destino !== '';
  const temSelo = args.selo !== undefined && args.selo !== '';

  if (temDestino === temSelo) {
    const comSpace = Object.entries(lerSelos(c.ambiente))
      .filter(([, selo]) => selo.space_padrao !== undefined)
      .map(([slug]) => slug);
    throw new ErroEsperado(
      temDestino
        ? 'informe `destino` OU `selo`, não os dois: o recorte da cobrança é um.'
        : 'informe `destino` ou `selo`: esta ferramenta não tem recorte padrão.',
      'Ela comenta em tarefa de outras pessoas, e "tudo" não é um padrão aceitável aqui. ' +
        `Os selos com space no cadastro são: ${comSpace.join(', ') || '(nenhum)'}. ` +
        'Ou passe `destino` como `space:<id>`, `folder:<id>` ou `list:<id>` — use `arvore` para os ids.',
    );
  }

  if (temSelo) {
    // O mapa selo → space vem do cadastro em git, nunca de constante em código:
    // é dado de equipe, e a guarda disso é `tests/status.test.ts`.
    const spaces = spacesDoSelo(c, args.selo as string);
    const destino = exigirDestinoPermitido(c.ambiente, `space:${spaces.spaceId}`);
    return {
      rotulo: `${destino.tipo}:${destino.id}`,
      spaceIds: [destino.id],
      projectIds: [],
      listIds: [],
      selo: spaces.slug,
    };
  }

  const destino = exigirDestinoPermitido(c.ambiente, args.destino as string);
  return {
    rotulo: `${destino.tipo}:${destino.id}`,
    spaceIds: destino.tipo === 'space' ? [destino.id] : [],
    projectIds: destino.tipo === 'folder' ? [destino.id] : [],
    listIds: destino.tipo === 'list' ? [destino.id] : [],
    selo: undefined,
  };
}

function spacesDoSelo(c: Contexto, pedido: string): { readonly slug: string; readonly spaceId: string } {
  const selos = Object.entries(lerSelos(c.ambiente));
  const alvo = pedido.trim().toLowerCase();
  const achado = selos.find(
    ([slug, selo]) => slug.toLowerCase() === alvo || selo.nome.toLowerCase() === alvo,
  );
  if (achado === undefined) {
    throw new ErroEsperado(
      `não existe selo '${pedido}' no cadastro.`,
      `Os selos cadastrados são: ${selos.map(([slug]) => slug).join(', ')}.`,
    );
  }
  const [slug, selo] = achado;
  if (selo.space_padrao === undefined) {
    throw new ErroEsperado(
      `o selo '${slug}' não tem \`space_padrao\`, e sem ele não há o que varrer.`,
      'O id do space entra pelo delta `definir_space_do_selo`, que gera o commit legível. Para ' +
        'achar o id, rode `arvore` sem argumento: ele vem como `space:<id>`.',
    );
  }
  return { slug, spaceId: String(selo.space_padrao) };
}

/**
 * `space.id` → slug do selo, para o texto e para o registro.
 *
 * Lê o cadastro inteiro e **ignora** selo sem `space_padrao`, o que é o avesso
 * do `spacesDosSelos` — que recusa, e está certo lá: numa dash, selo sem space é
 * recorte errado parecendo completo. Aqui o mapa é só rótulo, e deixar a
 * cobrança recusar porque um selo **não pedido** está pela metade no cadastro
 * seria falha sem relação com o que foi pedido. Space fora do cadastro aparece
 * como `space:<id>`, como `resumirTarefas` já faz.
 */
function rotulosDeSelo(c: Contexto): (spaceId: string) => string {
  const mapa = new Map<string, string>();
  for (const [slug, selo] of Object.entries(lerSelos(c.ambiente))) {
    if (selo.space_padrao === undefined) continue;
    mapa.set(String(selo.space_padrao), slug);
  }
  return (spaceId: string) => mapa.get(spaceId) ?? `space:${spaceId}`;
}

function comoCandidata(x: Candidata, selo: (spaceId: string) => string): z.infer<typeof CANDIDATA> {
  return {
    task_id: x.taskId,
    nome: x.nome,
    selo: selo(x.spaceId),
    lista: x.lista,
    status: x.status,
    dias_vencida: x.diasVencida,
    vence_em: isoDoDiaLocal(x.venceEmMs),
    pessoas: x.pessoas.map((p) => p.nome),
  };
}

/**
 * O texto, que é **o contrato** (§3.4) — e nesta fase é o único: não há app.
 *
 * Ele traz o que o critério de aceite pede: por tarefa, nome, selo, lista, há
 * quantos dias venceu, quem vai ser mencionado, e se ela já foi cobrada e
 * quando; o total; o custo **antes** de qualquer ficha; e, depois de cobrar, o
 * que a menção de fato fez, em palavras.
 */
export function comoTexto(s: SaidaDeCobranca): string {
  const linhas: string[] = [];

  if (s.aplicou) {
    const resolvidas = s.candidatas.filter((x) => x.mencao_resolvida === true).length;
    const viraramTexto = s.candidatas.filter((x) => x.mencao_resolvida === false).length;
    const incertas = s.candidatas.filter((x) => x.estado === 'incerto').length;
    const erros = s.candidatas.filter((x) => x.estado === 'erro').length;

    linhas.push(
      `COBRADO: ${s.cobradas} comentário(s) publicado(s) de ${s.candidatas.length} tentativa(s)` +
        `${incertas > 0 ? `, ${incertas} incerta(s)` : ''}${erros > 0 ? `, ${erros} com erro` : ''}.`,
      // "O que a menção de fato fez", em palavras: o campo é não documentado, e
      // dizer "cobrado" sem conferir seria afirmar o que não se sabe. E na
      // variante `tag` a conferência é por TEXTO: o id não volta do outro lado,
      // então o que se afirma é que o bloco voltou como menção — não qual pessoa
      // o ClickUp resolveu dentro dele.
      s.mencao_conferida
        ? `Menção conferida no ClickUp: ${resolvidas} voltaram como bloco de menção` +
            `${viraramTexto > 0 ? `, ${viraramTexto} que viraram TEXTO (a menção não resolveu — o campo é não documentado e pode ter mudado)` : ''}. ` +
            'A conferência é pelo texto do bloco: nesta variante o id da pessoa não volta na ' +
            'resposta, então ela não afirma QUAL pessoa o ClickUp marcou.'
        : 'Menção postada, notificação NÃO conferida: o comentário saiu com o bloco de menção, e ' +
            'se ele notificou a pessoa não foi verificado nesta chamada. Para conferir que a menção ' +
            'resolveu, use `conferir_no_clickup: true` (uma requisição por tarefa).',
      incertas > 0
        ? 'As incertas contam contra o teto de uma cobrança por tarefa: o comentário pode ter sido ' +
            'publicado, e perguntar de novo é o dano que este teto existe para evitar.'
        : '',
      '',
    );
  } else {
    // O custo primeiro quando nada foi escrito (§8.2): é o número com que se decide.
    linhas.push(
      `PRÉVIA — nada foi escrito. Cobrar custaria ${s.custo.requisicoes} requisição(ões), ` +
        `~${s.custo.estimativa} a ${s.custo.teto_por_minuto}/min.`,
      'Cada comentário menciona TODAS as pessoas da tarefa, num comentário só: a mesma pergunta ' +
        'duas vezes na mesma tarefa é o que isto evita.',
      '',
    );
  }

  linhas.push(
    `${s.total_de_candidatas} tarefa(s) a cobrar em ${s.recorte}` +
      `${s.selo === undefined ? '' : ` (selo ${s.selo})`}, ` +
      (s.corte_dias === 0 ? 'todas as vencidas.' : `vencidas há mais de ${dias(s.corte_dias)}.`),
    // O limite é estrito, e dizer isso evita a pergunta de quem contou no dedo e
    // achou uma tarefa a mais do que a lista mostra.
    (s.corte_dias === 0
      ? 'O corte é ESTRITO e em dia local: o que vence HOJE não entra — não está atrasado ainda.'
      : `O corte é ESTRITO e em dia local: vencida há exatamente ${dias(s.corte_dias)} não entra, ` +
        `só a partir de ${dias(s.corte_dias + 1)}.`) +
      ` A leitura varreu ${s.lidas} tarefa(s) em ${s.paginas} página(s), janela de ${s.janela_dias} dias.`,
    // O limite da LEITURA, dito porque ele é invisível no resultado: o que está
    // fora da janela não aparece nem como pulada, e silêncio aqui se lê como
    // "não há mais nada atrasado".
    `Tarefa vencida há mais de ${dias(s.janela_dias)} NÃO foi lida, logo não entra nesta lista: ` +
      'para alcançar o atrasado mais antigo, peça `janela_dias` maior.',
  );

  if (s.candidatas.length > 0) {
    linhas.push('', s.aplicou ? 'Cobradas:' : 'Seriam cobradas:');
    for (const x of s.candidatas) {
      const estado =
        x.estado === undefined
          ? ''
          : x.estado === 'ok'
            ? ` · comentado${x.comment_id === undefined ? '' : ` (#${x.comment_id})`}` +
              `${x.mencao_resolvida === false ? ' · MENÇÃO NÃO RESOLVEU' : ''}`
            : ` · ${x.estado.toUpperCase()}${x.erro === undefined ? '' : `: ${x.erro}`}`;
      linhas.push(
        `  ${x.selo.padEnd(12)} ${x.nome} — venceu ${ddmm(x.vence_em)}, há ${x.dias_vencida} dia(s)` +
          ` · ${x.status} · lista ${x.lista} · @${x.pessoas.join(', @')}${estado}`,
      );
    }
  }

  if (s.puladas.length > 0) {
    // Puladas com a data, sempre: "pulada" sem motivo é a ferramenta omitindo o
    // que decidiu — e aqui a decisão é definitiva, porque não se cobra duas vezes.
    linhas.push(
      '',
      `${s.puladas.length} tarefa(s) pulada(s), com o motivo de cada uma:`,
      ...s.puladas.map((p) => `  ${p.nome} — ${p.motivo}`),
      'O teto é UMA cobrança por tarefa, para sempre: uma tarefa continua atrasada depois de ' +
        'cobrada, e esta ferramenta não insiste. Recobrar é decisão humana, no ClickUp.',
    );
  }

  // Sempre, inclusive com `conferir_no_clickup: true`: ele confere a MENÇÃO
  // depois de comentar, e nunca procurou cobrança alheia. Gatear esta ressalva
  // nele fazia a única chamada que se anunciava olhando fora do registro local
  // ser justamente a que parava de avisar que não olhou.
  linhas.push(
    '',
    'O registro de cobrança é LOCAL: cobrança feita à mão no ClickUp, ou de outro clone deste ' +
      'repo, não aparece nas puladas — e `conferir_no_clickup` não muda isso, porque ele confere ' +
      'se a menção resolveu depois de comentar, não se alguém já cobrou antes.',
  );

  if (!s.aplicou) {
    linhas.push(
      '',
      // Esta frase é instrução para o modelo, e a versão errada dela já custou
      // uma criação que ninguém viu (corolário de 29/10/2026).
      'NÃO repita esta chamada por conta própria e NÃO chame `cobrar` sozinho. Mostre a lista acima ' +
        'para a pessoa, PERGUNTE se pode cobrar, e só então chame `cobrar` com `confirmar: true` e ' +
        `\`plan_hash: ${s.plan_hash}\`. São ${s.total_de_candidatas} notificação(ões) para outras ` +
        'pessoas, e não existe `descobrar`: comentário publicado não volta.',
    );
  }

  return linhas.filter((l, i, todas) => !(l === '' && todas[i - 1] === '')).join('\n');
}

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** `1 dia` / `15 dias` — plural escrito, porque esta frase é lida por gente. */
const dias = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
