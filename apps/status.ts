/*
 * A dash de status — tarefa 4b.4.
 *
 * Lê o `structuredContent` e nunca o texto: por `ontoolresult` o texto é o
 * próprio estruturado em JSON (medido em 27/10/2026, e dito no `texto()` da
 * ponte), então tela montada a partir dele mostraria JSON cru na primeira
 * abertura.
 *
 * **Todo filtro é local, e isso é requisito, não otimização.** O
 * `consultar_status` manda o cubo `selo × pessoa` com os quatro recortes já
 * calculados, então chip de selo, chip de pessoa e seletor de janela são contas
 * sobre um array que já está no iframe. Esta view **não chama `callServerTool`
 * para nada** — o que a 4b.5 afirma em teste, e o que impede alguém de resolver
 * um filtro novo com uma requisição que a pessoa que clicou não pediu.
 *
 * Os dois gráficos são **SVG inline desenhado à mão**, com as barras
 * **horizontais**: biblioteca de chart é origem externa e a CSP recusa (armadilha
 * 3), e nome longo é a regra aqui — a 1.5 descobriu isso com `Gustavo Sanches
 * Moreira Osório`, que em barra vertical não tem onde caber.
 *
 * E as três armadilhas de contagem do §P8b.1 aparecem na tela, não em nota de pé:
 * as tarefas **sem responsável** (um quarto do denominador) ficam ao lado dos
 * gráficos; `subtarefas` é dito, porque incluir ou não muda todos os números; e
 * os status de tipo `custom` são **listados com a contagem de cada**, que é o que
 * torna o mapeamento adiado uma leitura de tela em vez de uma investigação.
 */
import './comum/tokens.css';
import { conectar, elemento, estruturado, mostrarErro, texto } from './comum/ponte.ts';

interface Contagem {
  readonly em_aberto: number;
  readonly vencidas: number;
  readonly esta_semana: number;
  readonly proximos_30_dias: number;
}

interface Celula extends Contagem {
  readonly selo: string;
  /** Ausente é **sem responsável** — a célula das órfãs daquele selo. */
  readonly pessoa?: number;
}

interface Status {
  readonly hoje: string;
  readonly janela_dias: number;
  readonly janela: { readonly de: string; readonly ate: string };
  readonly subtarefas: boolean;
  readonly totais: Contagem;
  readonly sem_responsavel: Contagem;
  readonly selos: readonly ({
    readonly selo: string;
    readonly nome: string;
    readonly space_id: string;
  } & Contagem)[];
  readonly pessoas: readonly { readonly id: number; readonly nome: string }[];
  readonly celulas: readonly Celula[];
  readonly statuses_custom: readonly {
    readonly selo: string;
    readonly status: string;
    readonly quantas: number;
  }[];
  readonly detalhe: readonly {
    readonly nome: string;
    readonly selo: string;
    readonly lista: string;
    readonly status: string;
    readonly vence: string;
    readonly subtarefa: boolean;
    readonly pessoas: readonly string[];
  }[];
  readonly lidas: number;
  readonly terminais: number;
  readonly requisicoes: number;
  readonly paginas: number;
}

/** O recorte em foco. Os quatro vêm pré-calculados, então trocar é de graça (▲14). */
type Recorte = keyof Contagem;

const RECORTES: readonly { readonly chave: Recorte; readonly rotulo: string }[] = [
  { chave: 'vencidas', rotulo: 'vencidas' },
  { chave: 'esta_semana', rotulo: 'nesta semana' },
  { chave: 'proximos_30_dias', rotulo: 'próximos 30 dias' },
  { chave: 'em_aberto', rotulo: 'em aberto' },
];

/** Quantas pessoas cabem no gráfico. O que sobra é **dito**, nunca cortado em silêncio. */
const PESSOAS_NO_GRAFICO = 15;

function raizDaTela(): HTMLElement {
  const no = document.getElementById('raiz');
  if (no === null) throw new Error('o HTML da dash de status perdeu o #raiz');
  return no;
}

const raiz = raizDaTela();

let status: Status | undefined;
/** Vazio = todos os selos. Chip ligado entra aqui. */
const selosLigados = new Set<string>();
let pessoaLigada: number | undefined;
let recorte: Recorte = 'vencidas';

const SEMANA = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });

/**
 * A armadilha 4 do lado do navegador: `new Date('2026-11-03')` é meia-noite
 * **UTC**, que em `America/Sao_Paulo` é o dia 2 às 21h — a tela mostraria o dia
 * anterior ao que o ClickUp tem gravado. Montar por componente interpreta local.
 */
function diaLocal(iso: string): Date {
  const [ano, mes, dia] = iso.split('-').map(Number);
  return new Date(ano ?? 1970, (mes ?? 1) - 1, dia ?? 1);
}

function diaLegivel(iso: string): string {
  const semana = SEMANA.format(diaLocal(iso)).replace('.', '');
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)} ${semana}`;
}

/** Os selos em foco: os ligados, ou todos quando nenhum está. */
function selosEmFoco(s: Status): readonly string[] {
  return selosLigados.size === 0 ? s.selos.map((x) => x.selo) : [...selosLigados];
}

/**
 * Os números de manchete, com uma distinção que importa.
 *
 * **Sem filtro de pessoa**, eles saem da contagem **por selo** — que conta cada
 * tarefa uma vez. Somar o cubo aqui daria número maior, porque tarefa com dois
 * responsáveis está em duas células: é o achado 1 do §P8b.1, e o lugar onde ele
 * morderia primeiro é justamente o número grande no topo da tela.
 *
 * **Com filtro de pessoa**, a conta é do cubo — e aí "as tarefas dela" é
 * exatamente o que se quer, sem dupla contagem possível.
 */
function manchete(s: Status): Contagem {
  const foco = new Set(selosEmFoco(s));
  if (pessoaLigada === undefined) {
    return somar(s.selos.filter((x) => foco.has(x.selo)));
  }
  return somar(s.celulas.filter((c) => foco.has(c.selo) && c.pessoa === pessoaLigada));
}

function somar(itens: readonly Contagem[]): Contagem {
  return itens.reduce<Contagem>(
    (a, b) => ({
      em_aberto: a.em_aberto + b.em_aberto,
      vencidas: a.vencidas + b.vencidas,
      esta_semana: a.esta_semana + b.esta_semana,
      proximos_30_dias: a.proximos_30_dias + b.proximos_30_dias,
    }),
    { em_aberto: 0, vencidas: 0, esta_semana: 0, proximos_30_dias: 0 },
  );
}

interface PorPessoa {
  readonly nome: string;
  readonly em_aberto: number;
  readonly vencidas: number;
}

/** O agregado por pessoa do cubo, já filtrado pelos selos em foco. */
function porPessoa(s: Status): readonly PorPessoa[] {
  const foco = new Set(selosEmFoco(s));
  const nomes = new Map(s.pessoas.map((p) => [p.id, p.nome]));
  const soma = new Map<number, { em_aberto: number; vencidas: number }>();
  for (const c of s.celulas) {
    if (c.pessoa === undefined || !foco.has(c.selo)) continue;
    const atual = soma.get(c.pessoa) ?? { em_aberto: 0, vencidas: 0 };
    atual.em_aberto += c.em_aberto;
    atual.vencidas += c.vencidas;
    soma.set(c.pessoa, atual);
  }
  return [...soma]
    .map(([id, v]) => ({ nome: nomes.get(id) ?? `id ${id}`, ...v }))
    .sort((a, b) => b.vencidas - a.vencidas || b.em_aberto - a.em_aberto || a.nome.localeCompare(b.nome));
}

/** As órfãs dos selos em foco — o número que vai **ao lado** dos gráficos. */
function orfas(s: Status): Contagem {
  const foco = new Set(selosEmFoco(s));
  return somar(s.celulas.filter((c) => c.pessoa === undefined && foco.has(c.selo)));
}

function desenhar(): void {
  if (status === undefined) {
    raiz.replaceChildren(
      elemento('h1', { texto: 'Status das tarefas' }),
      elemento('p', { classe: 'cu-fraco', texto: 'Esperando o resultado do consultar_status…' }),
    );
    return;
  }
  const s = status;
  const quadro = elemento('div');
  const numeros = manchete(s);

  // 1. Os três números, vencidas primeiro — é o que a dash existe para mostrar.
  quadro.append(
    elemento('div', {
      classe: 'cu-manchete',
      filhos: [
        cartaoDeNumero(numeros.vencidas, 'vencidas', 'cu-vencidas'),
        cartaoDeNumero(numeros.esta_semana, 'vencem nesta semana'),
        cartaoDeNumero(numeros.em_aberto, 'em aberto'),
      ],
    }),
    elemento('div', {
      classe: 'cu-fraco',
      texto:
        '"Em aberto" é o denominador: tem data de vencimento E status de tipo diferente de ' +
        'done/closed. Tarefa sem data de vencimento não aparece em nenhum destes números.',
    }),
    elemento('div', {
      classe: 'cu-fraco',
      texto:
        `Janela ${diaLegivel(s.janela.de)} → ${diaLegivel(s.janela.ate)} (hoje ${diaLegivel(s.hoje)}) · ` +
        `subtarefas ${s.subtarefas ? 'INCLUÍDAS' : 'FORA'} · ${s.lidas} tarefas lidas em ` +
        `${s.requisicoes} requisição(ões), ${s.terminais} descartadas por done/closed`,
      dica: `hoje: ${s.hoje}`,
    }),
  );

  // 2. Os filtros, todos locais.
  quadro.append(
    secao('Selo', chipsDeSelo(s)),
    secao('Pessoa', chipsDePessoa(s)),
    secao('Recorte', chipsDeRecorte()),
  );

  // 3. Os dois gráficos, com as órfãs ao lado.
  const pessoas = porPessoa(s);
  const mostrando = pessoas.slice(0, PESSOAS_NO_GRAFICO);
  const graficos = elemento('div', {
    classe: 'cu-graficos',
    filhos: [
      grafico('Tarefas em aberto por pessoa', mostrando, (p) => p.em_aberto, 'cu-barra'),
      grafico('Vencidas por pessoa', mostrando, (p) => p.vencidas, 'cu-barra-perigo'),
      blocoDeOrfas(s),
    ],
  });
  quadro.append(
    secao(
      `Por pessoa (${mostrando.length} de ${pessoas.length})`,
      graficos,
      'A soma por pessoa não fecha com o denominador, e está certo: tarefa sem responsável não ' +
        'entra em pessoa nenhuma, e tarefa com duas entra em duas.',
    ),
  );
  if (pessoas.length > mostrando.length) {
    quadro.append(
      elemento('div', {
        classe: 'cu-fraco',
        texto: `${pessoas.length - mostrando.length} pessoa(s) com menos tarefas ficaram fora do gráfico.`,
      }),
    );
  }

  // 4. Por selo, em tabela — é o recorte que o chip filtra, visto por inteiro.
  quadro.append(secao('Por selo', tabelaDeSelos(s)));

  // 5. Os status de tipo `custom`: 23% do denominador, e a pergunta que falta.
  if (s.statuses_custom.length > 0) quadro.append(secao(...secaoDeCustom(s)));

  // 6. O detalhe que veio na resposta — limitado de propósito (4b.3).
  if (s.detalhe.length > 0) quadro.append(secao(...secaoDeDetalhe(s)));

  raiz.replaceChildren(quadro);
}

function cartaoDeNumero(valor: number, rotulo: string, classe?: string): HTMLElement {
  return elemento('div', {
    ...(classe === undefined ? {} : { classe }),
    filhos: [
      elemento('div', { classe: 'cu-grande', texto: String(valor) }),
      elemento('div', { classe: 'cu-fraco', texto: rotulo }),
    ],
  });
}

function secao(titulo: string, corpo: HTMLElement, nota?: string): HTMLElement {
  return elemento('section', {
    filhos: [
      elemento('h2', { texto: titulo }),
      ...(nota === undefined ? [] : [elemento('div', { classe: 'cu-fraco', texto: nota })]),
      corpo,
    ],
  });
}

/**
 * Um chip de filtro. É `<button>` com `aria-pressed`, e não um `<span>` com
 * `click`: o filtro é o controle principal desta tela, e controle que o teclado
 * não alcança é controle que metade das pessoas não tem.
 */
function chip(rotulo: string, ligado: boolean, aoClicar: () => void): HTMLElement {
  const b = elemento('button', { classe: 'cu-filtro', texto: rotulo }) as HTMLButtonElement;
  b.type = 'button';
  b.setAttribute('aria-pressed', String(ligado));
  b.addEventListener('click', () => {
    aoClicar();
    desenhar();
  });
  return b;
}

function chipsDeSelo(s: Status): HTMLElement {
  const chips = elemento('div', { classe: 'cu-chips' });
  chips.append(
    chip('todos', selosLigados.size === 0, () => selosLigados.clear()),
    ...s.selos.map((x) =>
      chip(`${x.nome} · ${x[recorte]}`, selosLigados.has(x.selo), () => {
        if (selosLigados.has(x.selo)) selosLigados.delete(x.selo);
        else selosLigados.add(x.selo);
      }),
    ),
  );
  return chips;
}

function chipsDePessoa(s: Status): HTMLElement {
  const chips = elemento('div', { classe: 'cu-chips' });
  chips.append(
    chip('todas', pessoaLigada === undefined, () => {
      pessoaLigada = undefined;
    }),
    ...s.pessoas.map((p) =>
      chip(p.nome, pessoaLigada === p.id, () => {
        pessoaLigada = pessoaLigada === p.id ? undefined : p.id;
      }),
    ),
  );
  return chips;
}

function chipsDeRecorte(): HTMLElement {
  const chips = elemento('div', { classe: 'cu-chips' });
  chips.append(
    ...RECORTES.map((r) =>
      chip(r.rotulo, recorte === r.chave, () => {
        recorte = r.chave;
      }),
    ),
  );
  return chips;
}

function blocoDeOrfas(s: Status): HTMLElement {
  const o = orfas(s);
  const total = manchete(s).em_aberto;
  const parte = total === 0 ? 0 : Math.round((o.em_aberto / total) * 100);
  return elemento('div', {
    classe: 'cu-orfas',
    filhos: [
      elemento('div', { classe: 'cu-grande', texto: String(o.em_aberto) }),
      elemento('div', { classe: 'cu-fraco', texto: `sem responsável (${parte}% do em aberto)` }),
      elemento('div', { classe: 'cu-fraco', texto: `${o.vencidas} delas vencidas` }),
      elemento('div', {
        classe: 'cu-fraco',
        texto:
          'Tarefa sem responsável não entra em pessoa nenhuma: é por isso que ela fica aqui, e ' +
          'não numa nota de pé.',
      }),
    ],
  });
}

const NS = 'http://www.w3.org/2000/svg';

/** Nó de SVG. `createElement` cria um HTML com o mesmo nome, que não desenha nada. */
function svg(etiqueta: string, atributos: Readonly<Record<string, string | number>>): SVGElement {
  const no = document.createElementNS(NS, etiqueta);
  for (const [chave, valor] of Object.entries(atributos)) no.setAttribute(chave, String(valor));
  return no;
}

/**
 * Um gráfico de barras **horizontais**, desenhado à mão.
 *
 * A geometria é em `viewBox` com `width: 100%`: o SVG acompanha a largura do
 * iframe sem `ResizeObserver` nosso, e a altura é função do número de barras — o
 * que mantém o `autoResize` da ponte com algo estável para reportar.
 *
 * O nome vai **em cima** da barra, e não numa coluna à esquerda: com
 * `Gustavo Sanches Moreira Osório` na lista, qualquer coluna de rótulo ou corta o
 * nome ou come metade da largura útil.
 */
function grafico(
  titulo: string,
  pessoas: readonly PorPessoa[],
  valorDe: (p: PorPessoa) => number,
  classeDaBarra: string,
): HTMLElement {
  const caixa = elemento('div', { classe: 'cu-grafico', filhos: [elemento('h2', { texto: titulo })] });
  if (pessoas.length === 0) {
    caixa.append(elemento('div', { classe: 'cu-fraco', texto: 'ninguém neste recorte.' }));
    return caixa;
  }

  const maior = Math.max(1, ...pessoas.map(valorDe));
  const ALTURA = 34;
  const LARGURA = 300;
  const grafico_ = svg('svg', {
    viewBox: `0 0 ${LARGURA} ${pessoas.length * ALTURA}`,
    width: '100%',
    height: pessoas.length * ALTURA,
    role: 'img',
    'aria-label': titulo,
  });

  pessoas.forEach((p, i) => {
    const valor = valorDe(p);
    const y = i * ALTURA;

    // `textContent` e não markup: nome de pessoa vem da API, e é texto de
    // terceiro como qualquer outro (o mesmo motivo do `elemento()` da ponte).
    const rotulo = svg('text', { x: 0, y: y + 12, class: 'cu-rotulo-de-barra' });
    rotulo.textContent = p.nome;
    const valorNo = svg('text', { x: LARGURA - 30, y: y + 27, class: 'cu-valor-de-barra' });
    valorNo.textContent = String(valor);

    grafico_.append(
      rotulo,
      svg('rect', {
        x: 0,
        y: y + 18,
        width: Math.max(1, (valor / maior) * (LARGURA - 34)),
        height: 10,
        rx: 2,
        class: classeDaBarra,
      }),
      valorNo,
    );
  });

  caixa.append(grafico_);
  return caixa;
}

function tabelaDeSelos(s: Status): HTMLElement {
  const tabela = elemento('table');
  tabela.append(
    elemento('tr', {
      filhos: ['selo', 'vencidas', 'nesta semana', 'próximos 30', 'em aberto', 'space'].map((t) =>
        elemento('th', { texto: t }),
      ),
    }),
  );
  for (const x of s.selos) {
    tabela.append(
      elemento('tr', {
        filhos: [
          elemento('td', { texto: `${x.nome} (${x.selo})` }),
          elemento('td', { texto: String(x.vencidas) }),
          elemento('td', { texto: String(x.esta_semana) }),
          elemento('td', { texto: String(x.proximos_30_dias) }),
          elemento('td', { texto: String(x.em_aberto) }),
          elemento('td', { classe: 'cu-mono', texto: x.space_id }),
        ],
      }),
    );
  }
  return tabela;
}

function secaoDeCustom(s: Status): [string, HTMLElement, string] {
  const quantas = s.statuses_custom.reduce((soma, x) => soma + x.quantas, 0);
  const chips = elemento('div', { classe: 'cu-chips' });
  for (const x of s.statuses_custom) {
    chips.append(elemento('span', { classe: 'cu-chip', texto: `${x.selo}: ${x.status} · ${x.quantas}` }));
  }
  return [
    `Status de tipo custom (${quantas} de ${s.totais.em_aberto} em aberto)`,
    chips,
    'O `type` do ClickUp só marca done e closed como terminais, então um status customizado que na ' +
      'prática encerra o trabalho continua contando como em aberto. Quais encerram é decisão de quem ' +
      'conhece o fluxo, e está adiada de propósito — esta lista é o que a torna uma leitura de tela.',
  ];
}

function secaoDeDetalhe(s: Status): [string, HTMLElement, string] {
  const lista = elemento('div', { classe: 'cu-arvore' });
  for (const d of s.detalhe) {
    lista.append(
      elemento('div', {
        classe: 'cu-no',
        filhos: [
          elemento('span', { classe: 'cu-data', texto: diaLegivel(d.vence), dica: d.vence }),
          elemento('span', { classe: 'cu-nome', texto: d.nome }),
          elemento('span', { classe: 'cu-chip', texto: d.selo }),
          elemento('span', { classe: 'cu-chip', texto: d.status }),
          ...(d.subtarefa ? [elemento('span', { classe: 'cu-fraco', texto: 'subtarefa' })] : []),
          elemento('span', {
            classe: d.pessoas.length === 0 ? 'cu-pessoas cu-vazio' : 'cu-pessoas',
            texto: d.pessoas.length === 0 ? 'sem responsável' : d.pessoas.join(', '),
          }),
          elemento('span', { classe: 'cu-fraco', texto: d.lista }),
        ],
      }),
    );
  }
  return [
    `As ${s.detalhe.length} com vencimento mais antigo`,
    lista,
    'O detalhe é limitado na resposta de propósito: as tarefas cruas não cruzam a fronteira do MCP, ' +
      'e o que a tela precisa para responder "quanto" é o agregado. Para ver mais, chame o ' +
      '`consultar_status` com `limite` maior.',
  ];
}

try {
  await conectar({
    nome: 'status',
    aoReceberResultado: (resultado) => {
      const recebido = estruturado<Status>(resultado);
      if (recebido === undefined) {
        mostrarErro(raiz, new Error(`resultado sem status:\n${texto(resultado)}`));
        return;
      }
      status = recebido;
      selosLigados.clear();
      pessoaLigada = undefined;
      desenhar();
    },
  });
  desenhar();
} catch (erro) {
  mostrarErro(raiz, erro);
}
