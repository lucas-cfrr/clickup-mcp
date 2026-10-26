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
  /** A grade do selo. Ausente = ninguém é atribuído. */
  readonly fonte?: FonteDeAtribuicao | undefined;
}): Plano {
  const avisos: string[] = [];
  const variaveis: Record<string, Valor> = {
    today: paraIso(hoje()),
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

function corpoDaTarefa(
  espec: EspecDeTarefa,
  start: Dia,
  fonte: FonteDeAtribuicao | undefined,
): TarefaDoPlano {
  const corpo: Record<string, Valor> = {};
  for (const [chave, valor] of Object.entries(espec)) {
    if (chave === 'subtasks' || chave === 'checklists') continue;
    if (chave === 'due_in_days' || chave === 'due_in_months' || chave === 'start_in_days') continue;
    corpo[chave] = valor as Valor;
  }

  if (espec.due_in_days !== undefined || espec.due_in_months !== undefined) {
    const base = somarMeses(start, inteiro(espec.due_in_months, 'due_in_months', espec.name));
    corpo['due_date'] = toMs(somarDias(base, inteiro(espec.due_in_days, 'due_in_days', espec.name)));
    corpo['due_date_time'] ??= false;
  }
  if (espec.start_in_days !== undefined) {
    corpo['start_date'] = toMs(somarDias(start, inteiro(espec.start_in_days, 'start_in_days', espec.name)));
    corpo['start_date_time'] ??= false;
  }

  const atribuicao = fonte ? atribuicaoPara(espec.name, fonte) : undefined;

  return {
    corpo,
    assignees: atribuicao?.pessoas.map((p) => p.id) ?? [],
    atribuicao,
    checklists: (espec.checklists ?? []).map((c) => ({ ...(c as Record<string, Valor>) })),
    // A data base das subtarefas é a da tarefa mãe — inclusive a do dia da
    // repetição, e é isso que faz "Postagem" vencer no dia do post.
    subtasks: (espec.subtasks ?? []).map((sub) => corpoDaTarefa(sub, start, fonte)),
  };
}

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

/** As variáveis que quem aplica o template precisa informar. */
export function variaveisDoTemplate(nomes: readonly string[]): readonly string[] {
  const internas = new Set<string>([...EMBUTIDAS, ...DE_REPETICAO]);
  return nomes.filter((n) => !internas.has(n));
}
