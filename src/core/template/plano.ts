/**
 * Tarefa 2.5: o `buildPlan` — template + variáveis + data base → o que será
 * criado. **Nada de rede aqui**, e nada de id de ClickUp além dos que a grade do
 * selo já guarda.
 *
 * Uma divergência de forma em relação ao Python, deliberada (▲10 do plano): lá o
 * nó do plano é um dicionário só, misturando o corpo que vai para a API com
 * `subtasks`, `checklists` e `assignee_names`, que **não** são campos da API. Aqui
 * o nó separa `corpo` de orquestração e de metadado. Três ganhos concretos: o
 * `aplicar` da 3b não precisa saber quais chaves remover antes de um `POST`; o
 * plano carrega **qual linha do selo casou com a tarefa** (§4.3, a mitigação da
 * armadilha do "contém"), que no formato plano não teria lugar; e a paridade com
 * o golden passa a ser uma projeção explícita, que é o que o ▲1 já pedia.
 */
import { ErroEsperado } from '../erros.ts';
import { normalizar } from '../selos/nomes.ts';
import type { Pessoa, Selo } from '../selos/schema.ts';
import {
  deIso,
  type Dia,
  diaDaSemana,
  diasDoMes,
  hoje,
  indiceDoDiaDaSemana,
  MESES,
  paraIso,
  somarDias,
  somarMeses,
  toMs,
} from './datas.ts';
import type { EspecDeTarefa, Template } from './parse.ts';
import { render, type Valor } from './placeholders.ts';

/** Variáveis que o `buildPlan` preenche sozinho. */
export const EMBUTIDAS = ['today', 'start', 'mes', 'ano', 'mes_nome', 'aa'] as const;
/** Variáveis que só existem dentro de tarefa com `repeat`. */
export const DE_REPETICAO = ['dia', 'n'] as const;

export interface Atribuicao {
  /** Quais linhas da grade casaram com o nome da tarefa, na ordem da grade. */
  readonly linhas: readonly string[];
  /** Quem entrou, sem repetir, na ordem em que as linhas casaram. */
  readonly pessoas: readonly Pessoa[];
}

export interface TarefaDoPlano {
  /** O corpo do `POST /list/{id}/task`, com as chaves não especiais intactas. */
  readonly corpo: Readonly<Record<string, Valor>>;
  /** Os ids que vão em `assignees` na criação. Vazio = tarefa sem responsável. */
  readonly assignees: readonly number[];
  readonly atribuicao: Atribuicao | undefined;
  readonly checklists: readonly Valor[];
  readonly subtasks: readonly TarefaDoPlano[];
}

export interface Plano {
  readonly list: Readonly<Record<string, Valor>>;
  readonly custom_fields: readonly Valor[] | undefined;
  readonly statuses: readonly Valor[] | undefined;
  readonly tasks: readonly TarefaDoPlano[];
  /** O que o plano precisa dizer em voz alta — `file:` ignorado, por exemplo. */
  readonly avisos: readonly string[];
}

/** De onde saem os responsáveis: a grade de um selo, ou nada. */
export interface FonteDeAtribuicao {
  readonly selo: string;
  readonly grade: Selo['grade'];
}

export function buildPlan(opcoes: {
  readonly template: Template;
  readonly variaveis: Readonly<Record<string, Valor>>;
  readonly start: Dia;
  /**
   * O dia que `{{today}}` renderiza. Ausente = o relógio do processo.
   *
   * Ele **entra** porque o plano tem de ser remontável: `{{today}}` lido do
   * relógio faz o mesmo template render diferente amanhã, o `plan_hash` divergir
   * e `retomar_execucao` recusar para sempre com "o template, a grade do selo ou
   * as variáveis mudaram" — acusando um template que ninguém tocou. Quem escreve
   * grava o dia usado na procedência (como já grava o `start`) e o devolve aqui.
   * O default continua sendo o relógio, para o `planejar` não ter de dizer nada.
   */
  readonly hoje?: Dia | undefined;
  /** A grade do selo. Ausente = ninguém é atribuído. */
  readonly fonte?: FonteDeAtribuicao | undefined;
}): Plano {
  const avisos: string[] = [];
  const variaveis: Record<string, Valor> = {
    today: paraIso(opcoes.hoje ?? hoje()),
    start: paraIso(opcoes.start),
    mes: String(opcoes.start.mes).padStart(2, '0'),
    ano: String(opcoes.start.ano),
    mes_nome: MESES[opcoes.start.mes - 1] as string,
    aa: String(opcoes.start.ano % 100).padStart(2, '0'),
    ...opcoes.variaveis,
  };

  // As tarefas ficam de fora deste render: as repetidas ganham {{dia}}/{{n}} e a
  // própria data base, então cada cópia renderiza com variáveis diferentes.
  const semTarefas: Record<string, Valor> = {};
  for (const [chave, valor] of Object.entries(opcoes.template)) {
    if (chave !== 'tasks') semTarefas[chave] = valor as Valor;
  }
  const renderizado = render(semTarefas, variaveis) as Record<string, Valor>;

  const fonte = resolverFonte(opcoes.template, renderizado, opcoes.fonte, avisos);

  const tasks: TarefaDoPlano[] = [];
  for (const bruta of opcoes.template.tasks ?? []) {
    for (const { dia, extras } of repeticoes(bruta, opcoes.start)) {
      const semRepeat = { ...bruta } as Record<string, Valor>;
      delete semRepeat['repeat'];
      delete semRepeat['weekday'];
      const renderizada = render(semRepeat, { ...variaveis, ...extras }) as unknown as EspecDeTarefa;
      tasks.push(corpoDaTarefa(renderizada, dia, fonte));
    }
  }

  const lista = { ...(renderizado['list'] as Record<string, Valor>) };
  if (!lista['name']) {
    throw new ErroEsperado('a lista precisa de nome: defina `list.name` no template.');
  }

  return {
    list: lista,
    custom_fields: (renderizado['custom_fields'] as Valor[] | undefined)?.map((f) => ({
      ...(f as Record<string, Valor>),
    })),
    statuses: (renderizado['statuses'] as Valor[] | undefined)?.map((s) => ({
      ...(s as Record<string, Valor>),
    })),
    tasks,
    avisos,
  };
}

/**
 * `assign_by_selo: true` usa o selo da chamada; `assign_by_team` é lido por
 * compatibilidade e aponta para o selo pelo valor de `team` já renderizado
 * (`"{{selo}}"` → `"Logos"`). O `file:` é **ignorado com aviso** (§5.2): a grade
 * mora no `selos.yaml`, e ler o CSV aqui recriaria a segunda fonte de verdade.
 */
function resolverFonte(
  template: Template,
  renderizado: Readonly<Record<string, Valor>>,
  fonte: FonteDeAtribuicao | undefined,
  avisos: string[],
): FonteDeAtribuicao | undefined {
  const porTeam = renderizado['assign_by_team'] as { team?: string; file?: string } | undefined;

  if (!template.assign_by_selo && porTeam === undefined) return undefined;

  if (fonte === undefined) {
    throw new ErroEsperado(
      'este template atribui responsáveis por selo, e nenhum selo foi informado.',
      'Passe `selo` nas variáveis. `listar_selos` mostra os cadastrados.',
    );
  }

  if (porTeam !== undefined) {
    if (porTeam.file !== undefined) {
      avisos.push(
        `assign_by_team.file ('${porTeam.file}') foi ignorado: os responsáveis vêm do cadastro de ` +
          'selo em selos/selos.yaml, não do CSV. O CSV entrou uma vez, por importação.',
      );
    }
    const pedido = porTeam.team;
    if (pedido !== undefined && normalizar(pedido) !== normalizar(fonte.selo)) {
      // Não é erro: `team` pode trazer o NOME do selo (`Logos`) e a fonte o slug
      // (`logos`). Só avisa quando são de fato selos diferentes.
      avisos.push(
        `assign_by_team.team pede '${pedido}' e o selo informado é '${fonte.selo}': os responsáveis ` +
          `vieram de '${fonte.selo}'.`,
      );
    }
  }

  return fonte;
}

/**
 * Porte do `names_for`: a tarefa cujo nome **contém** o nome da linha recebe as
 * pessoas daquela célula. `Copy` casa com `Copy`, `Copywriting` **e**
 * `Copy Combo` — é o comportamento de hoje, os 5 templates dependem dele, e o que
 * existe para compensar é **visibilidade**: a linha que casou vai no plano.
 */
export function atribuicaoPara(nomeDaTarefa: string, fonte: FonteDeAtribuicao): Atribuicao | undefined {
  const alvo = normalizar(nomeDaTarefa);
  const linhas: string[] = [];
  const pessoas: Pessoa[] = [];
  const vistos = new Set<number>();

  for (const [linha, doCelula] of Object.entries(fonte.grade)) {
    if (!alvo.includes(normalizar(linha))) continue;
    linhas.push(linha);
    for (const pessoa of doCelula) {
      if (vistos.has(pessoa.id)) continue;
      vistos.add(pessoa.id);
      pessoas.push(pessoa);
    }
  }

  return linhas.length > 0 ? { linhas, pessoas } : undefined;
}

/**
 * As chaves que o `corpo` **não** carrega: ou são orquestração, ou viram outra
 * chave depois de calculadas. Uma que escape daqui vai inteira para o
 * `POST /list/{id}/task`, e o ClickUp aceita campo desconhecido em silêncio —
 * então o sintoma de esquecer uma é uma tarefa sem vencimento, não um erro.
 */
const CHAVES_ESPECIAIS = new Set([
  'subtasks',
  'checklists',
  'due_in_days',
  'due_in_months',
  'start_in_days',
  // Fase 4c, as do avulso: `descricao` vira `description`, as duas de vencimento
  // viram `due_date` e `responsaveis` vira `assignees`.
  'descricao',
  'vence_em',
  'vence_em_dias',
  'responsaveis',
]);

/** A tarefa mãe, para quem precisa do vencimento dela — ou da frase que a nomeia. */
interface Mae {
  readonly nome: string;
  readonly vencimento: Dia | undefined;
}

/**
 * **Duas semânticas de vencimento convivem aqui, e é decisão.**
 *
 * - `due_in_days` / `due_in_months` / `start_in_days` contam do **`start`** do
 *   plano. É a semântica do `assignments.py`, com 21 golden files atrás — e por
 *   isso ela não muda nem ganha caso novo.
 * - `vence_em` / `vence_em_dias` são da fase 4c e contam da **tarefa mãe**.
 *   Vieram do avulso, onde não existe "mês do plano": existe um pedido com
 *   datas próprias, e o offset que faz sentido é o relativo à mãe.
 *
 * Misturar as duas na mesma tarefa é **recusa**, não precedência: a diferença
 * entre "3 dias depois do início do mês" e "3 dias depois da mãe" é invisível na
 * resposta e visível só no ClickUp, uma semana depois.
 *
 * E a recursão vai nas **duas direções**, que é a mudança de verdade:
 *
 * - com `vence_em` explícito, ele é a base das filhas (**topo → baixo**);
 * - sem ele, as filhas resolvem primeiro e o vencimento da mãe é o **mais
 *   tardio dos descendentes**, em qualquer nível (**baixo → topo**). A mãe vence
 *   quando a última filha vence.
 */
function corpoDaTarefa(
  espec: EspecDeTarefa,
  start: Dia,
  fonte: FonteDeAtribuicao | undefined,
  mae?: Mae | undefined,
): TarefaDoPlano {
  const corpo: Record<string, Valor> = {};
  for (const [chave, valor] of Object.entries(espec)) {
    if (CHAVES_ESPECIAIS.has(chave)) continue;
    corpo[chave] = valor as Valor;
  }

  if (espec['descricao'] !== undefined) corpo['description'] = String(espec['descricao']);

  const proprio = vencimentoProprio(espec, mae);

  if (espec.due_in_days !== undefined || espec.due_in_months !== undefined) {
    const base = somarMeses(start, inteiro(espec.due_in_months, 'due_in_months', espec.name));
    corpo['due_date'] = toMs(somarDias(base, inteiro(espec.due_in_days, 'due_in_days', espec.name)));
    corpo['due_date_time'] ??= false;
  }
  if (espec.start_in_days !== undefined) {
    corpo['start_date'] = toMs(somarDias(start, inteiro(espec.start_in_days, 'start_in_days', espec.name)));
    corpo['start_date_time'] ??= false;
  }

  // A data base das subtarefas é a da tarefa mãe — inclusive a do dia da
  // repetição, e é isso que faz "Postagem" vencer no dia do post.
  const subtasks = (espec.subtasks ?? []).map((sub) =>
    corpoDaTarefa(sub, start, fonte, { nome: espec.name, vencimento: proprio }),
  );

  if (proprio !== undefined) {
    corpo['due_date'] = toMs(proprio);
    corpo['due_date_time'] ??= false;
  } else if (corpo['due_date'] === undefined && algumaFilhaVenceNoAvulso(espec)) {
    // **As duas condições protegem os 21 goldens**, e a primeira foi defeito
    // antes de ser comentário: sem ela, a derivação de baixo para cima
    // sobrescrevia o `due_date` que `due_in_days` acabou de calcular, e o
    // `Desenvolvimento` do `sprint` passou a vencer no dia da última subtarefa
    // em vez de no dia que o template manda.
    //
    // A segunda é o que faz a proteção ser **estrutural** e não sorte: a
    // derivação só vale onde alguma descendente usa as chaves do avulso. Sem
    // ela, um template futuro em que a mãe não tem `due_in_days` e as filhas
    // têm passaria a ganhar um vencimento que o Python nunca deu — e o sintoma
    // seria a paridade reprovando num template que ninguém tocou.
    const maisTardio = ultimoVencimento(subtasks);
    if (maisTardio !== undefined) {
      // Já está em ms, e vindo do `toMs` de uma filha: é meio-dia local, como
      // todo o resto (armadilha 4).
      corpo['due_date'] = maisTardio;
      corpo['due_date_time'] ??= false;
    }
  }

  const atribuicao = atribuicaoDaTarefa(espec, fonte);

  return {
    corpo,
    assignees: atribuicao?.pessoas.map((p) => p.id) ?? [],
    atribuicao,
    checklists: (espec.checklists ?? []).map((c) => ({ ...(c as Record<string, Valor>) })),
    subtasks,
  };
}

/**
 * O vencimento que **esta** tarefa declara, em `Dia` — `undefined` quando ela
 * não declara nenhum e o vencimento vai sair das filhas.
 */
function vencimentoProprio(espec: EspecDeTarefa, mae: Mae | undefined): Dia | undefined {
  const absoluto = espec['vence_em'];
  const relativo = espec['vence_em_dias'];
  if (absoluto === undefined && relativo === undefined) return undefined;

  if (absoluto !== undefined && relativo !== undefined) {
    throw new ErroEsperado(
      `a tarefa '${espec.name}' tem 'vence_em' e 'vence_em_dias' ao mesmo tempo.`,
      'Use um dos dois: `vence_em` é a data, `vence_em_dias` é o deslocamento em dias a partir do ' +
        'vencimento da tarefa mãe. Escolher um por você seria decidir a data no seu lugar.',
    );
  }

  if (espec.due_in_days !== undefined || espec.due_in_months !== undefined) {
    throw new ErroEsperado(
      `a tarefa '${espec.name}' mistura as duas semânticas de vencimento.`,
      '`due_in_days`/`due_in_months` contam do `start` do plano; `vence_em`/`vence_em_dias` contam ' +
        'da tarefa mãe. As duas na mesma tarefa dariam datas diferentes sem nenhum aviso.',
    );
  }

  if (absoluto !== undefined) return deIso(String(absoluto));

  if (mae === undefined || mae.vencimento === undefined) {
    throw new ErroEsperado(
      `a tarefa '${espec.name}' usa 'vence_em_dias', e a tarefa mãe ` +
        `${mae === undefined ? '(não há mãe: é tarefa de topo)' : `'${mae.nome}'`} não tem vencimento próprio.`,
      '`vence_em_dias` conta do vencimento da mãe, e o da mãe — quando ela não o declara — é o mais ' +
        'tardio das filhas: as duas coisas juntas não têm de onde partir. Dê um `vence_em` à mãe, ou ' +
        'uma data absoluta a esta tarefa.',
    );
  }

  return somarDias(mae.vencimento, inteiro(relativo as number | string, 'vence_em_dias', espec.name));
}

/**
 * Alguma descendente declara vencimento pelas chaves do avulso? É o que
 * autoriza a mãe a herdar o vencimento de baixo — ver o `corpoDaTarefa`.
 */
function algumaFilhaVenceNoAvulso(espec: EspecDeTarefa): boolean {
  return (espec.subtasks ?? []).some(
    (sub) =>
      sub['vence_em'] !== undefined || sub['vence_em_dias'] !== undefined || algumaFilhaVenceNoAvulso(sub),
  );
}

/** O `due_date` mais tardio desta subárvore, em ms. É o que a mãe herda de baixo. */
function ultimoVencimento(tarefas: readonly TarefaDoPlano[]): number | undefined {
  let maior: number | undefined;
  for (const t of tarefas) {
    const candidatos = [t.corpo['due_date'], ultimoVencimento(t.subtasks)];
    for (const c of candidatos) {
      if (typeof c === 'number' && (maior === undefined || c > maior)) maior = c;
    }
  }
  return maior;
}

/**
 * A precedência do §4c: `responsaveis` explícito → grade do selo por "contém" →
 * ninguém. O explícito aparece no plano como a linha `(explícito)`, e não como
 * ausência de linha: a tela e o texto listam a linha que casou em cada tarefa
 * (§4.3), e "nenhuma linha" tem de continuar significando "ninguém foi
 * atribuído", não "alguém foi atribuído por outro caminho".
 */
function atribuicaoDaTarefa(
  espec: EspecDeTarefa,
  fonte: FonteDeAtribuicao | undefined,
): Atribuicao | undefined {
  const explicito = espec['responsaveis'] as readonly Pessoa[] | undefined;
  if (explicito !== undefined && explicito.length > 0) {
    return { linhas: [LINHA_EXPLICITA], pessoas: [...explicito] };
  }
  return fonte ? atribuicaoPara(espec.name, fonte) : undefined;
}

/** O nome que o plano dá à atribuição que não veio da grade. */
export const LINHA_EXPLICITA = '(explícito)';

/** O `int()` do Python, com a frase dizendo qual tarefa e qual campo. */
function inteiro(valor: number | string | undefined, campo: string, tarefa: string): number {
  if (valor === undefined) return 0;
  const n = typeof valor === 'number' ? valor : Number(String(valor).trim());
  if (!Number.isFinite(n) || !Number.isInteger(n)) {
    throw new ErroEsperado(
      `a tarefa '${tarefa}' tem ${campo} = ${JSON.stringify(valor)}, que não é um número inteiro de dias.`,
      'Se o valor vem de variável, confira o que foi passado em `vars`.',
    );
  }
  return n;
}

interface Repeticao {
  readonly dia: Dia;
  readonly extras: Readonly<Record<string, Valor>>;
}

/** Porte do `_repetitions`: uma cópia por dia do mês, ou por ocorrência do dia da semana. */
function repeticoes(espec: EspecDeTarefa, start: Dia): readonly Repeticao[] {
  if (espec.repeat === undefined) return [{ dia: start, extras: {} }];

  const dias = diasDoMes(start);
  if (espec.repeat === 'days_of_month') {
    return dias.map((dia) => ({ dia, extras: { dia: dia.dia } }));
  }

  const alvo = indiceDoDiaDaSemana(espec.weekday);
  return dias
    .filter((d) => diaDaSemana(d) === alvo)
    .map((dia, i) => ({ dia, extras: { n: i + 1, dia: dia.dia } }));
}
