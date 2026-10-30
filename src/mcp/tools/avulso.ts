/**
 * Fase 4c: `planejar_avulso` — a porta para o trabalho que **não repete**.
 *
 * Toda escrita deste servidor passava por um dos cinco templates de
 * `templates/*.yaml`. Para um pedido de cliente, uma frente que nasce e morre,
 * a saída era commitar um template de uso único ou criar à mão no ClickUp e
 * perder o registro de execução inteiro.
 *
 * **Um tool só, em dois modos**, e não `planejar_avulso` → `aplicar`. O motivo
 * é mecânico: o `aplicar` remonta o plano a partir de `template` + `vars`, e uma
 * espec efêmera não tem arquivo para remontar — dar um argumento `espec` ao
 * `aplicar` seria a segunda porta de escrita que todo o desenho evita.
 *
 * **O contrato de escrita é o MESMO do `aplicar`, e isso é decisão de 29/10/2026
 * que desfaz o "atalho de uma chamada" da issue #17.** A issue desenhava
 * `confirmar: true` podendo criar na primeira invocação, argumentando que
 * obrigar duas chamadas para três tarefas é cerimônia e que a revisão se perderia
 * "por escolha declarada de quem chamou". O problema do atalho é quem faz a
 * escolha: num host, quem monta os argumentos é o modelo, e `confirmar: true` na
 * primeira chamada é uma criação que **ninguém viu**. Então:
 *
 * - `confirmar` é campo **obrigatório** do `inputSchema` — quem chama declara a
 *   intenção, e não a omite;
 * - `confirmar: true` **exige** o `plan_hash` de um planejamento anterior. São
 *   duas chamadas, como no `aplicar`: planeja → alguém lê o texto → confirma com
 *   o hash. O hash é o que amarra o que foi lido ao que vai ser criado (§4.2), e
 *   é o que pega a grade do selo ou os membros mudando no meio.
 *
 * A consequência que não se esconde: **esta foi a segunda ferramenta que
 * escreve**, e por isso a descrição do `aplicar` passou a dizer "uma das duas" —
 * hoje "uma das três", desde que a fase 4d acrescentou o `cobrar`. Fingir o
 * contrário sairia caro — a descrição é o que o modelo lê para decidir.
 */
import { z } from 'zod';
import { lerCacheDeMembros } from '../../core/clickup/membros.ts';
import { ErroEsperado } from '../../core/erros.ts';
import { type EspecAvulsa, type TarefaAvulsa, templateDaEspec } from '../../core/plano/avulso.ts';
import { custoDoPlano } from '../../core/plano/custo.ts';
import { exigirDestinoPermitido } from '../../core/plano/destino.ts';
import { canonico, planHash } from '../../core/plano/hash.ts';
import { montarPlano } from '../../core/plano/montar.ts';
import { resolverUsuarios } from '../../core/selos/nomes.ts';
import type { Pessoa } from '../../core/selos/schema.ts';
import { hojeEmSaoPaulo, paraIso } from '../../core/template/datas.ts';
import type { EspecDeTarefa } from '../../core/template/parse.ts';
import type { TarefaDoPlano } from '../../core/template/plano.ts';
import { ONDE_POR_O_TOKEN } from '../../lib/config.ts';
import { type Contexto, executarPlano } from './aplicar.ts';

/**
 * Uma tarefa como ela **chega** da chamada: nomes de pessoa em texto, data em
 * expressão. A forma recursiva é declarada à mão (e não por `z.lazy`) porque o
 * `inputSchema` publicado é lido por modelos que não são o Claude: três níveis
 * explícitos dizem mais do que um `$ref`, e três níveis é mais do que qualquer
 * pedido pontual usa. O quarto nível é **recusado**, não descartado — ver o
 * `NIVEL_3`.
 */
const FOLHA = z.object({
  nome: z
    .string()
    .min(1)
    .describe(
      'O nome da tarefa no ClickUp. É o que casa a linha da grade do selo. Texto literal: ' +
        '`{{...}}` é recusado, porque um pedido avulso não tem variáveis.',
    ),
  descricao: z
    .string()
    .optional()
    .describe('Vai no corpo da tarefa, como `description`. Texto literal, como o `nome`.'),
  vence_em: z
    .string()
    .optional()
    .describe(
      'A data: AAAA-MM-DD, dd/mm/aaaa, dd/mm (próxima ocorrência futura), hoje, amanhã, ' +
        '"em N dias", "nesta quinta" ou "próxima quinta".',
    ),
  vence_em_dias: z
    .number()
    .int()
    .optional()
    .describe(
      'Deslocamento em dias a partir do vencimento da tarefa MÃE (pode ser negativo). ' +
        'Exige que a mãe tenha `vence_em`. Não pode vir junto com `vence_em`.',
    ),
  responsaveis: z
    .array(z.string().min(1))
    .optional()
    .describe(
      'Nomes das pessoas, resolvidos contra os membros do workspace. Presente, GANHA da grade do ' +
        'selo; ausente, a grade decide pelo nome da tarefa.',
    ),
});

/**
 * O chão da árvore, e ele **recusa** em vez de truncar.
 *
 * O teto de três níveis é escolha (acima); o que não é escolha é ele ser mudo.
 * `z.object` **tira** chave desconhecida em vez de reprovar, então um
 * `subtarefas` no terceiro nível sairia do `parse` com `success: true` e o fundo
 * da árvore descartado — a dash e o texto mostrariam três níveis, alguém
 * confirmaria, e as tarefas de baixo nunca seriam criadas: sem recusa, sem
 * aviso, e sem aparecer em `sem_responsavel`. É o modo de falha que este repo
 * recusa em todo lugar (os quatro deltas de selo; a mistura `vence_em`/
 * `due_in_days`): campo que some sem erro nenhum. Daí o `z.never`, que troca o
 * truncamento por uma frase.
 */
const NIVEL_3 = FOLHA.extend({
  subtarefas: z
    .never({
      error:
        'não existe quarto nível de subtarefa: o teto é a tarefa mãe mais dois níveis. ' +
        'Junte o que está no fundo ao nível de cima, ou faça dois pedidos.',
    })
    .optional(),
});
const NIVEL_2 = FOLHA.extend({ subtarefas: z.array(NIVEL_3).optional() });
const NIVEL_1 = FOLHA.extend({ subtarefas: z.array(NIVEL_2).optional() });

export const ENTRADA_AVULSO = {
  destino: z
    .string()
    .describe(
      'Onde criar: `list:<id>` põe as tarefas numa lista que JÁ existe (o caso comum de uma tarefa ' +
        'avulsa); `space:<id>` ou `folder:<id>` criam uma lista nova, e aí `lista` é obrigatório. ' +
        'Conferido contra a allowlist de escrita, que é literal: `space:X` liberado NÃO autoriza ' +
        '`list:Y` dentro de X.',
    ),
  lista: z
    .string()
    .optional()
    .describe('O nome da lista a criar. Obrigatório com space/folder; com `list:<id>` é recusado.'),
  selo: z
    .string()
    .optional()
    .describe(
      'O selo, por slug ou por nome. É o que dá o responsável por queda, pela grade: a tarefa cujo ' +
        'nome CONTÉM o nome da linha recebe as pessoas dela.',
    ),
  tarefa: NIVEL_1.describe(
    'A tarefa mãe, com as subtarefas dentro de `subtarefas`. O teto é a mãe mais DOIS níveis: um ' +
      'quarto nível é recusado, não descartado.',
  ),
  confirmar: z
    .boolean()
    .describe(
      'Obrigatório. **Use `false`.** Com `false`, planeja, devolve o `plan_hash` e abre a dash com a ' +
        'tarefa esquematizada e o botão de confirmar — e a confirmação é DA PESSOA, pelo botão, não ' +
        'sua. `true` existe para o botão da dash e para o host que não renderiza dash; nesse caso ' +
        'PERGUNTE primeiro. `true` exige o `plan_hash` de uma chamada anterior.',
    ),
  plan_hash: z
    .string()
    .optional()
    .describe(
      'O hash devolvido por um `planejar_avulso` com `confirmar: false`. **Obrigatório quando ' +
        '`confirmar: true`**: sem ele, ou diferente, a chamada é recusada. É o que garante que o que ' +
        'foi revisado é o que vai ser criado, e o que pega a grade do selo ou os membros mudando ' +
        'entre as duas chamadas.',
    ),
  aguardar_segundos: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Com `confirmar: true`, quantos segundos esperar o fim dentro desta chamada.'),
};

const NO = z.object({
  nome: z.string(),
  /** 0 é a tarefa mãe. A ordem do array é a de criação, nível a nível (3b.1). */
  profundidade: z.number(),
  due_date: z.string().optional(),
  descricao: z.boolean().optional(),
  /**
   * As linhas da grade que casaram com ESTA tarefa, ou `(explícito)` quando os
   * responsáveis vieram da chamada. É a mitigação da armadilha do "contém"
   * (§4.3): casamento indesejado aparece aqui, antes de escrever.
   */
  linhas: z.array(z.string()).optional(),
  pessoas: z.array(z.string()).optional(),
});

/**
 * O pedido **já resolvido**, de volta na resposta — e é o que torna a dash
 * autossuficiente.
 *
 * A dash precisa poder confirmar, e confirmar é chamar esta mesma ferramenta com
 * os MESMOS argumentos mais o `plan_hash`. A saída não os tinha: `tarefas[]` é a
 * árvore achatada para ler, com `descricao` como booleano e as pessoas já
 * formatadas para tela — remontar o pedido a partir dela seria perder a descrição
 * e adivinhar nome de gente.
 *
 * **Resolvido, e não como foi digitado**, e isso é o ponto: as datas voltam em
 * `AAAA-MM-DD` e as pessoas pelo `username` do ClickUp. Ecoar `'em 10 dias'` faria
 * a confirmação da dash reresolver a expressão — e uma dash aberta às 23h59 e
 * confirmada às 00h01 criaria um plano diferente do revisado, ou (com sorte)
 * esbarraria na recusa do `plan_hash`. Já resolvido, a volta é determinística: o
 * mesmo plano, o mesmo hash.
 */
const PEDIDO_ECOADO = z.object({
  destino: z.string(),
  lista: z.string().optional(),
  selo: z.string().optional(),
  tarefa: NIVEL_1,
});

export const SAIDA_PLANEJAR_AVULSO = z.object({
  /** O pedido resolvido, para a dash poder confirmar sem remontar nada. */
  pedido: PEDIDO_ECOADO,
  plan_hash: z.string(),
  destino: z.string(),
  lista: z.string(),
  /** A lista já existia (destino `list:<id>`) ou vai ser criada? */
  lista_ja_existe: z.boolean(),
  selo: z.string().optional(),
  total_de_tarefas: z.number(),
  subtarefas: z.number(),
  primeira_data: z.string().optional(),
  ultima_data: z.string().optional(),
  tarefas: z.array(NO),
  /** As que não casaram linha nenhuma e não trouxeram responsável: listadas, nunca omitidas. */
  sem_responsavel: z.array(z.string()),
  custo: z.object({
    requisicoes: z.number(),
    estimativa: z.string(),
    segundos: z.number(),
    teto_por_minuto: z.number(),
  }),
  avisos: z.array(z.string()),
  // Os campos da aplicação, presentes só com `confirmar: true`.
  aplicou: z.boolean(),
  execucao_id: z.number().optional(),
  iniciada: z.boolean().optional(),
  terminou: z.boolean().optional(),
  esperou_segundos: z.number().optional(),
  na_fila_atras_de: z.number().optional(),
  motivo: z.string().optional(),
});

export type SaidaDeAvulso = z.infer<typeof SAIDA_PLANEJAR_AVULSO>;

export interface ArgumentosDeAvulso {
  readonly destino: string;
  readonly lista?: string | undefined;
  readonly selo?: string | undefined;
  readonly tarefa: z.infer<typeof NIVEL_1>;
  readonly confirmar?: boolean | undefined;
  readonly plan_hash?: string | undefined;
  readonly aguardar_segundos?: number | undefined;
}

export async function planejarAvulso(c: Contexto, args: ArgumentosDeAvulso): Promise<SaidaDeAvulso> {
  // O destino é conferido **antes** de qualquer outra coisa, inclusive antes de
  // resolver nome de pessoa: é a recusa mais barata e a que mais confunde quando
  // aparece por último. Aqui não há a assimetria do `planejar` (digitado recusa,
  // padrão avisa): o destino de um avulso é sempre digitado.
  const destino = exigirDestinoPermitido(c.ambiente, args.destino);

  // Os nomes de pessoa são resolvidos AQUI, e não no núcleo, porque o cache de
  // membros é banco e `src/core/` não o conhece (check:core). O que desce é
  // `Pessoa[]`, já com id.
  const espec: EspecAvulsa = {
    destino,
    ...(args.lista === undefined ? {} : { lista: args.lista }),
    ...(args.selo === undefined ? {} : { selo: args.selo }),
    tarefa: comPessoasResolvidas(c, args.tarefa),
    // O dia de **quem pede**, não o do processo: ver `hojeEmSaoPaulo`.
    hoje: hojeEmSaoPaulo(),
  };

  const template = templateDaEspec(espec);
  const {
    plano,
    selo,
    sha,
    start,
    hoje: diaDeHoje,
  } = montarPlano({
    ambiente: c.ambiente,
    espec: template,
    // O mesmo dia que leu as expressões de data: o de quem pede, não o do
    // processo. Ele é o que `{{today}}` renderizaria, e é o que a procedência
    // grava para a retomada remontar igual amanhã.
    hoje: paraIso(espec.hoje),
    ...(args.selo === undefined ? {} : { selo: args.selo }),
  });

  const naLista = destino.tipo === 'list';
  const custo = custoDoPlano(plano, c.balde?.ritmoPorMinuto, naLista);
  const tokenFp = c.tokenFp ?? 'sem-token';
  const hashDeAgora = planHash(plano, tokenFp);

  // **Escrever exige o hash, e o hash tem de bater.** A recusa por ausência vem
  // antes da recusa por divergência de propósito: quem chamou com
  // `confirmar: true` e sem hash não errou o hash — ele pulou a revisão, e a
  // frase tem de dizer isso, não falar de template editado.
  if (args.confirmar === true && args.plan_hash === undefined) {
    throw new ErroEsperado(
      'esta chamada CRIA coisas no ClickUp, e `confirmar: true` exige o `plan_hash`.',
      'Rode esta mesma ferramenta com `confirmar: false` primeiro: ela devolve o plano — mãe, ' +
        'filhas, a linha do selo que casou em cada uma e o custo em requisições — mais o ' +
        '`plan_hash`. Confira, e então repita com `confirmar: true` e aquele hash. As duas chamadas ' +
        'existem para que o que vai ser criado tenha sido lido por alguém.',
    );
  }

  // E o hash conferido quando vem: é o que pega a grade do selo, os membros ou
  // uma data relativa mudando entre o planejar e o confirmar.
  if (args.plan_hash !== undefined && args.plan_hash !== hashDeAgora) {
    throw new ErroEsperado(
      'o `plan_hash` não corresponde ao pedido de agora.',
      'Alguma coisa mudou entre as duas chamadas: a grade do selo, os membros do workspace, uma ' +
        'data relativa que virou outro dia — ou o token é outro. Rode `planejar_avulso` de novo, ' +
        'confira, e use o hash novo.',
    );
  }

  const nos = arvore(plano.tasks);
  const datas = nos
    .map((n) => n.due_date)
    .filter((d): d is string => d !== undefined)
    .sort();

  const base: SaidaDeAvulso = {
    pedido: {
      destino: `${destino.tipo}:${destino.id}`,
      ...(args.lista === undefined ? {} : { lista: args.lista }),
      ...(selo === undefined ? {} : { selo }),
      tarefa: comoPedido(template.tasks?.[0] as EspecDeTarefa),
    },
    plan_hash: hashDeAgora,
    destino: `${destino.tipo}:${destino.id}`,
    lista: String(plano.list['name']),
    lista_ja_existe: naLista,
    ...(selo === undefined ? {} : { selo }),
    total_de_tarefas: nos.length,
    subtarefas: nos.filter((n) => n.profundidade > 0).length,
    ...(datas[0] === undefined ? {} : { primeira_data: datas[0] }),
    ...(datas.at(-1) === undefined ? {} : { ultima_data: datas.at(-1) as string }),
    tarefas: nos,
    sem_responsavel: nos.filter((n) => (n.pessoas ?? []).length === 0).map((n) => n.nome),
    custo: {
      requisicoes: custo.requisicoes,
      estimativa: custo.estimativa,
      segundos: custo.segundos,
      teto_por_minuto: custo.teto_por_minuto,
    },
    avisos: [...plano.avisos],
    aplicou: false,
  };

  if (args.confirmar !== true) return base;

  if (!c.cliente || !c.tokenFp) {
    throw new ErroEsperado('para criar no ClickUp é preciso um token.', ONDE_POR_O_TOKEN);
  }

  // **A MESMA máquina de execução do `aplicar`**: trava, registro append-only,
  // segundo plano, espera. É o que faz `status_execucao` e `retomar_execucao`
  // funcionarem numa execução avulsa como em qualquer outra.
  const r = await executarPlano(c, {
    plano,
    destino,
    aguardarSegundos: args.aguardar_segundos,
    previsto: String(custo.requisicoes),
    procedencia: {
      template: '(avulso)',
      templateSha: sha,
      // A espec canônica É a procedência: é o que a retomada remonta, porque não
      // existe arquivo em `templates/` a reler.
      espec: canonico(template),
      selo: selo ?? '(sem selo)',
      // **O `start` e o `today` entram aqui, e não são redundância com a espec.**
      // As datas da espec já são ISO absoluto, e `{{...}}` no texto de um avulso
      // é recusado (`plano/avulso.ts`) — então hoje nada do plano avulso depende
      // do relógio. O que se grava é a independência: o `buildPlan` injeta
      // `today`, `start`, `mes`, `ano`, `mes_nome` e `aa` e renderiza o nome e a
      // descrição, e é ele que decide o que é embutido. Sem os dois gravados, a
      // retomada remonta com o relógio DELA; basta o render mudar de ideia para
      // o hash não bater e `retomar_execucao` recusar para sempre com "o plano
      // não é mais o mesmo", acusando um template que não existe. É o mesmo
      // defeito que o `aplicar` já tinha tido, e o conserto é o mesmo.
      vars: JSON.stringify({
        ...(selo === undefined ? {} : { selo: { valor: selo, origem: 'argumento' as const } }),
        start: { valor: paraIso(start), origem: 'argumento' as const },
        today: { valor: paraIso(diaDeHoje), origem: 'argumento' as const },
      }),
      planHash: hashDeAgora,
    },
  });

  return {
    ...base,
    aplicou: r.iniciada,
    iniciada: r.iniciada,
    terminou: r.terminou,
    esperou_segundos: r.esperou_segundos,
    ...(r.execucao_id === undefined ? {} : { execucao_id: r.execucao_id }),
    ...(r.na_fila_atras_de === undefined ? {} : { na_fila_atras_de: r.na_fila_atras_de }),
    ...(r.motivo === undefined ? {} : { motivo: r.motivo }),
  };
}

/**
 * Nome de pessoa → `Pessoa`, contra o cache de membros, **de uma vez para toda
 * a árvore**.
 *
 * A resolução é agregada de propósito: `resolverUsuarios` junta todos os
 * problemas numa frase só (§7.6), e descobrir um nome errado por rodada é o que
 * faz um pedido de três tarefas levar três tentativas. O `rotulo` guarda o texto
 * que foi digitado — `Emily` e `Emily Lima` são dois rótulos da mesma pessoa, e
 * é o rótulo que vai no texto da resposta.
 */
function comPessoasResolvidas(c: Contexto, t: z.infer<typeof NIVEL_1>): TarefaAvulsa {
  const membros = lerCacheDeMembros(c.db);

  const resolver = (nomes: readonly string[]): readonly Pessoa[] => {
    if (membros.length === 0) {
      throw new ErroEsperado(
        'não há membros no cache para resolver os responsáveis.',
        'Rode `membros` com `atualizar: true` uma vez — é 1 requisição — e repita a chamada. Ou ' +
          'deixe `responsaveis` de fora e use a grade do selo.',
      );
    }
    return resolverUsuarios(membros, nomes).map((r) => ({
      id: r.membro.id,
      nome: r.membro.username,
      ...(r.rotulo === r.membro.username ? {} : { rotulo: r.rotulo }),
    }));
  };

  // Um tipo só para andar na árvore, porque os três níveis do `inputSchema` são
  // três tipos diferentes e a recursão é a mesma nos três.
  type Bruta = z.infer<typeof FOLHA> & { readonly subtarefas?: readonly Bruta[] | undefined };

  const andar = (bruta: Bruta): TarefaAvulsa => ({
    nome: bruta.nome,
    ...(bruta.descricao === undefined ? {} : { descricao: bruta.descricao }),
    ...(bruta.vence_em === undefined ? {} : { vence_em: bruta.vence_em }),
    ...(bruta.vence_em_dias === undefined ? {} : { vence_em_dias: bruta.vence_em_dias }),
    ...(bruta.responsaveis === undefined ? {} : { responsaveis: resolver(bruta.responsaveis) }),
    ...(bruta.subtarefas === undefined ? {} : { subtarefas: bruta.subtarefas.map(andar) }),
  });

  // O `as` é o único do arquivo, e é na fronteira: os três níveis do
  // `inputSchema` são três tipos distintos de propósito (para o schema publicado
  // não ter `$ref`), e `Bruta` é a forma recursiva que eles todos satisfazem.
  return andar(t as Bruta);
}

/**
 * A tarefa na forma da **entrada**, para voltar na resposta — e tirada do
 * `Template` já montado, **não** da espec que chegou.
 *
 * A diferença é a que faz o eco valer: na espec o `vence_em` ainda é expressão
 * (`'em 10 dias'`), e é o `templateDaEspec` que a resolve para `AAAA-MM-DD`.
 * Ecoar a expressão faria a dash reresolvê-la ao confirmar — uma dash aberta às
 * 23h59 e confirmada às 00h01 criaria um plano diferente do revisado, ou (com
 * sorte) esbarraria na recusa do `plan_hash`. Foi defeito antes de ser
 * comentário: o teste do eco pegou.
 *
 * As pessoas viram `username`, e não o rótulo digitado: o `resolverUsuarios`
 * prioriza igualdade exata de `username` (§4.2), então o `username` resolve para
 * o mesmo id sem ambiguidade — e id igual é hash igual.
 */
function comoPedido(t: EspecDeTarefa): z.infer<typeof NIVEL_1> {
  const andar = (tarefa: EspecDeTarefa): z.infer<typeof FOLHA> & { subtarefas?: unknown } => {
    const responsaveis = tarefa['responsaveis'] as readonly Pessoa[] | undefined;
    const descricao = tarefa['descricao'] as string | undefined;
    const venceEm = tarefa['vence_em'] as string | undefined;
    const venceEmDias = tarefa['vence_em_dias'] as number | undefined;
    return {
      nome: tarefa.name,
      ...(descricao === undefined ? {} : { descricao }),
      ...(venceEm === undefined ? {} : { vence_em: venceEm }),
      ...(venceEmDias === undefined ? {} : { vence_em_dias: venceEmDias }),
      ...(responsaveis === undefined ? {} : { responsaveis: responsaveis.map((p) => p.nome) }),
      ...(tarefa.subtasks === undefined || tarefa.subtasks.length === 0
        ? {}
        : { subtarefas: tarefa.subtasks.map(andar) }),
    };
  };
  return andar(t) as z.infer<typeof NIVEL_1>;
}

/** A árvore achatada, com `profundidade` em vez de `subtasks` — como no `planejar`. */
function arvore(tarefas: readonly TarefaDoPlano[]): z.infer<typeof NO>[] {
  const nos: z.infer<typeof NO>[] = [];
  const andar = (lista: readonly TarefaDoPlano[], profundidade: number): void => {
    for (const t of lista) {
      const due = t.corpo['due_date'];
      nos.push({
        nome: String(t.corpo['name']),
        profundidade,
        ...(typeof due === 'number' ? { due_date: paraIso(doMs(due)) } : {}),
        ...(t.corpo['description'] === undefined ? {} : { descricao: true }),
        ...(t.atribuicao === undefined
          ? {}
          : { linhas: [...t.atribuicao.linhas], pessoas: t.atribuicao.pessoas.map(comoTextoDaPessoa) }),
      });
      andar(t.subtasks, profundidade + 1);
    }
  };
  andar(tarefas, 0);
  return nos;
}

/** O rótulo digitado, com o nome de hoje no ClickUp ao lado quando eles diferem. */
const comoTextoDaPessoa = (p: Pessoa): string =>
  p.rotulo === undefined || p.rotulo === p.nome ? p.nome : `${p.rotulo} (${p.nome})`;

const doMs = (ms: number) => {
  const d = new Date(ms);
  return { ano: d.getFullYear(), mes: d.getMonth() + 1, dia: d.getDate() };
};

/**
 * O texto, que é **o contrato** para quem não tem app (§3.4). Ele traz tudo o
 * que o critério de aceite pede: mãe, filhas, responsável por filha, **a linha
 * do selo que casou** em cada uma, as que ficaram sem responsável, o vencimento
 * de cada e o custo em requisições.
 */
export function comoTexto(s: SaidaDeAvulso): string {
  const linhas: string[] = [];

  if (s.aplicou) {
    linhas.push(
      s.terminou
        ? `CRIADO. Execução #${s.execucao_id} terminou dentro desta chamada (esperou ${s.esperou_segundos}s).`
        : `CRIANDO. Execução #${s.execucao_id} começou e ainda roda (esperei ${s.esperou_segundos}s). ` +
            `Acompanhe com \`status_execucao\` { execucao_id: ${s.execucao_id}, aguardar_segundos: 30 } ` +
            '— a espera é dentro da chamada; não use `sleep`.',
      '',
    );
  } else if (s.iniciada === false) {
    linhas.push(`NÃO iniciada: ${s.motivo}`, '');
  }

  // O custo primeiro quando nada foi criado (§8.2): é o número com que se decide.
  linhas.push(
    `Custo: ${s.custo.requisicoes} requisições, ~${s.custo.estimativa} a ${s.custo.teto_por_minuto}/min.`,
    s.lista_ja_existe
      ? `Na lista que já existe (${s.destino}): nenhuma lista é criada e os status dela não são tocados.`
      : `Lista nova "${s.lista}" em ${s.destino}.`,
    `${s.total_de_tarefas} tarefa(s): 1 mãe + ${s.subtarefas} subtarefa(s)` +
      `${s.selo === undefined ? ', sem selo' : ` · selo ${s.selo}`}.`,
  );
  if (s.primeira_data !== undefined) {
    linhas.push(
      s.primeira_data === s.ultima_data
        ? `Vencimento: ${ddmm(s.primeira_data)}.`
        : `Vencimentos de ${ddmm(s.primeira_data)} a ${ddmm(s.ultima_data as string)}.`,
    );
  }

  linhas.push('', 'Tarefas:');
  for (const no of s.tarefas) {
    const recuo = '  '.repeat(no.profundidade + 1);
    const quando = no.due_date === undefined ? '' : ` — vence ${ddmm(no.due_date)}`;
    const quem =
      (no.linhas ?? []).length === 0
        ? ' · SEM responsável'
        : ` · linha ${(no.linhas ?? []).join('+')} → ${(no.pessoas ?? []).join(', ') || '(ninguém)'}`;
    linhas.push(`${recuo}${no.nome}${quando}${quem}${no.descricao ? ' · com descrição' : ''}`);
  }

  if (s.sem_responsavel.length > 0) {
    // Listadas, nunca omitidas: tarefa sem responsável é uma decisão a tomar, e
    // uma lista que esconde isso é uma lista que parece completa.
    linhas.push(
      '',
      `${s.sem_responsavel.length} tarefa(s) sem responsável: ${s.sem_responsavel.join(', ')}.`,
      'Nenhuma linha da grade casou com o nome delas. Passe `responsaveis` nessas tarefas, ou ' +
        'renomeie para conter o nome da linha — o casamento é por "contém".',
    );
  }

  if (!s.aplicou && s.iniciada !== false) {
    linhas.push(
      '',
      // **Esta frase é instrução para o modelo, e já esteve errada.** Ela dizia
      // "repita esta chamada com confirmar: true", e foi exatamente o que o
      // modelo fez: planejou e criou sozinho, sem ninguém ver — a dash apareceu
      // duas vezes, a segunda já com a tarefa criada. Quem confirma é a pessoa.
      'NÃO repita esta chamada por conta própria. A resposta acima abre uma dash com a tarefa ' +
        'esquematizada e um botão de confirmação: mostre-a e **espere a pessoa confirmar**. ' +
        'A criação é dela, não sua.',
      `Se este host não renderiza dash, mostre o que está escrito aqui, PERGUNTE se pode criar, e só ` +
        `então repita com \`confirmar: true\` e \`plan_hash: ${s.plan_hash}\`.`,
    );
  }

  if (s.avisos.length > 0) linhas.push('', ...s.avisos.map((a) => `aviso: ${a}`));
  return linhas.join('\n');
}

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
