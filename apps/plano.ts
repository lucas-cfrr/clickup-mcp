/*
 * A dash do `planejar` — tarefa 4.2.
 *
 * Ela lê o `structuredContent` e nunca o texto: por `ontoolresult` o texto é o
 * próprio estruturado em JSON (medido em 27/10/2026; está dito no `texto()` da
 * ponte), então tela montada a partir dele mostraria JSON cru na primeira
 * abertura e prosa no clique do botão.
 *
 * A ordem da tela é a ordem da decisão, e é a mesma do texto (§8.2): **custo
 * primeiro** — é o número com que se decide aplicar um selo agora e os outros
 * depois —, depois o que vai ser criado, depois de onde veio cada variável, e por
 * último a árvore, que é onde se revisa o casamento por "contém" (armadilha 2):
 * cada tarefa diz **qual linha casou** e **quem entrou por ela**.
 *
 * O botão de aplicar é de dois toques, de propósito. O `aplicar` já exige
 * `confirmar: true` para provar que alguém quis criar, mas num iframe um clique
 * sem volta cria 124 tarefas no ClickUp — e este servidor não tem ferramenta que
 * apague nada, em nenhuma versão do escopo. O segundo toque é o que transforma
 * "cliquei sem ver" em "confirmei o número".
 */
import type { App } from '@modelcontextprotocol/ext-apps';
import './comum/tokens.css';
import { conectar, elemento, estruturado, mostrarErro, texto } from './comum/ponte.ts';

/** Um nó da árvore do plano, achatado — o espelho do `NO_DO_PLANO` do servidor. */
interface No {
  readonly nome: string;
  readonly profundidade: number;
  readonly start_date?: string;
  readonly due_date?: string;
  readonly linhas?: readonly string[];
  readonly pessoas?: readonly string[];
  readonly checklists?: number;
  readonly itens_de_checklist?: number;
}

interface Plano {
  readonly custo: {
    readonly requisicoes: number;
    readonly estimativa: string;
    readonly segundos: number;
    readonly teto_por_minuto: number;
    readonly observacao: string;
  };
  readonly plan_hash: string;
  readonly destino?: string;
  readonly template: string;
  readonly sha: string;
  readonly selo?: string;
  readonly lista: string;
  readonly start: string;
  readonly variaveis: Readonly<Record<string, { readonly valor: string; readonly origem: string }>>;
  readonly total_de_tarefas: number;
  readonly tarefas_mae: number;
  readonly subtarefas: number;
  readonly checklists: number;
  readonly itens_de_checklist: number;
  readonly campos: number;
  readonly statuses: number;
  readonly primeira_data?: string;
  readonly ultima_data?: string;
  readonly linhas_que_casaram: Readonly<Record<string, number>>;
  readonly mostrando: number;
  readonly tarefas: readonly No[];
  readonly avisos: readonly string[];
}

/** O que o `aplicar` devolve na hora; o acompanhamento é da dash de execução (4.3). */
interface Aplicacao {
  readonly execucao_id?: number;
  readonly iniciada: boolean;
  readonly destino: string;
  readonly lista: string;
  readonly requisicoes_previstas: number;
  readonly estimativa: string;
  readonly na_fila_atras_de?: number;
  readonly motivo?: string;
}

function raizDaTela(): HTMLElement {
  const no = document.getElementById('raiz');
  if (no === null) throw new Error('o HTML da dash de plano perdeu o #raiz');
  return no;
}

const raiz = raizDaTela();

let app: App | undefined;
let plano: Plano | undefined;
/** O segundo toque do botão de aplicar — vira `true` no primeiro. */
let confirmando = false;
/** Recado de uma ação: a execução que começou, ou o porquê de não ter começado. */
let recado: { readonly tom: 'sucesso' | 'erro'; readonly frase: string } | undefined;
/** Verdadeiro quando um `replanejar` devolveu `plan_hash` diferente do revisado. */
let planoMudou = false;

/*
 * As datas, com a armadilha 4 do lado do navegador.
 *
 * `new Date('2026-11-03')` é meia-noite **UTC**, e em `America/Sao_Paulo` isso é
 * o dia 2 às 21h — a tela mostraria o dia anterior ao que o ClickUp vai gravar. O
 * servidor combina a data com meio-dia local justamente para isso não acontecer;
 * aqui o equivalente é montar a data pelos componentes, que `new Date(ano, mês,
 * dia)` interpreta como local.
 */
const SEMANA = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });

function diaLocal(iso: string): Date {
  const [ano, mes, dia] = iso.split('-').map(Number);
  return new Date(ano ?? 1970, (mes ?? 1) - 1, dia ?? 1);
}

/** `2026-11-03` → `03/11 ter`. O ISO completo vai na dica, que é onde o ano cabe. */
function diaLegivel(iso: string): string {
  const semana = SEMANA.format(diaLocal(iso)).replace('.', '');
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)} ${semana}`;
}

function desenhar(): void {
  if (plano === undefined) {
    raiz.replaceChildren(
      elemento('h1', { texto: 'Plano' }),
      elemento('p', { classe: 'cu-fraco', texto: 'Esperando o resultado do planejar…' }),
    );
    return;
  }
  const p = plano;
  const quadro = elemento('div');

  // 1. O custo, na linha de cima.
  quadro.append(
    elemento('div', {
      classe: 'cu-custo',
      filhos: [
        elemento('strong', { texto: `${p.custo.requisicoes} requisições` }),
        elemento('span', { texto: ` · ~${p.custo.estimativa} a ${p.custo.teto_por_minuto}/min` }),
        elemento('div', { classe: 'cu-fraco', texto: p.custo.observacao }),
      ],
    }),
  );

  // 2. O que vai ser criado, e onde.
  quadro.append(
    elemento('h1', {
      texto: `${p.template}${p.selo === undefined ? '' : ` × ${p.selo}`} → "${p.lista}"`,
    }),
    elemento('div', {
      classe: 'cu-fraco',
      texto:
        `start ${p.start} · sha ${p.sha} · plan_hash ${p.plan_hash.slice(0, 16)}…` +
        `${p.destino === undefined ? '' : ` · destino ${p.destino}`}`,
      dica: `plan_hash completo: ${p.plan_hash}`,
    }),
    elemento('div', {
      classe: 'cu-numeros',
      filhos: [
        numero(String(p.total_de_tarefas), 'tarefas'),
        numero(`${p.tarefas_mae} + ${p.subtarefas}`, 'topo + subtarefas'),
        ...(p.statuses > 0 ? [numero(String(p.statuses), 'status')] : []),
        ...(p.campos > 0 ? [numero(String(p.campos), 'campos')] : []),
        ...(p.checklists > 0 ? [numero(`${p.checklists}/${p.itens_de_checklist}`, 'checklists/itens')] : []),
        ...(p.primeira_data === undefined
          ? []
          : [
              numero(
                `${diaLegivel(p.primeira_data)} → ${diaLegivel(p.ultima_data ?? p.primeira_data)}`,
                'datas',
              ),
            ]),
      ],
    }),
  );

  for (const aviso of p.avisos) {
    quadro.append(elemento('div', { classe: 'cu-aviso', texto: `aviso: ${aviso}` }));
  }

  // 3. As variáveis, com a origem — que é o que explica um valor inesperado.
  const vars = elemento('table');
  vars.append(
    elemento('tr', {
      filhos: [
        elemento('th', { texto: 'variável' }),
        elemento('th', { texto: 'valor' }),
        elemento('th', { texto: 'origem' }),
      ],
    }),
  );
  for (const [nome, v] of Object.entries(p.variaveis)) {
    vars.append(
      elemento('tr', {
        filhos: [
          elemento('td', { classe: 'cu-mono', texto: nome }),
          elemento('td', { texto: v.valor }),
          elemento('td', { classe: 'cu-fraco', texto: v.origem }),
        ],
      }),
    );
  }
  quadro.append(secao('Variáveis', vars));

  // 4. As linhas do selo que casaram, com a contagem de cada.
  const linhas = Object.entries(p.linhas_que_casaram);
  if (linhas.length > 0) {
    const chips = elemento('div', { classe: 'cu-chips' });
    for (const [linha, quantas] of linhas) {
      chips.append(elemento('span', { classe: 'cu-chip', texto: `${linha} · ${quantas} tarefa(s)` }));
    }
    quadro.append(
      secao(
        'Linhas do selo que casaram',
        chips,
        'O casamento é por "contém": `Copy` casa com `Copy Combo`. Confira abaixo, por tarefa.',
      ),
    );
  }

  // 5. A árvore. É a parte que se revisa, e por isso ela vem inteira.
  quadro.append(secao(`Tarefas (${p.mostrando} de ${p.tarefas_mae} no topo)`, arvore(p.tarefas)));
  if (p.mostrando < p.tarefas_mae) {
    quadro.append(botao(`Ver as outras ${p.tarefas_mae - p.mostrando}`, (b) => replanejar(b, 999)));
  }

  // 6. O botão que aplica, com o `plan_hash` deste plano.
  quadro.append(acao(p));
  if (recado !== undefined) {
    quadro.append(
      elemento('div', {
        classe: recado.tom === 'erro' ? 'cu-erro' : 'cu-ok',
        texto: recado.frase,
      }),
    );
  }

  raiz.replaceChildren(quadro);
}

function numero(valor: string, rotulo: string): HTMLElement {
  return elemento('div', {
    classe: 'cu-numero',
    filhos: [elemento('strong', { texto: valor }), elemento('div', { classe: 'cu-fraco', texto: rotulo })],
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
 * A árvore, com recuo por `profundidade` — que é por isso que o nó do servidor é
 * achatado em vez de aninhado.
 */
function arvore(nos: readonly No[]): HTMLElement {
  const lista = elemento('div', { classe: 'cu-arvore' });
  for (const no of nos) {
    const linha = elemento('div', { classe: 'cu-no' });
    linha.style.paddingLeft = `calc(${no.profundidade} * var(--cu-esp-3))`;
    linha.append(elemento('span', { classe: 'cu-nome', texto: no.nome }));

    for (const [rotulo, iso] of [
      ['começa', no.start_date],
      ['vence', no.due_date],
    ] as const) {
      if (iso === undefined) continue;
      linha.append(elemento('span', { classe: 'cu-data', texto: `${rotulo} ${diaLegivel(iso)}`, dica: iso }));
    }

    // Por tarefa: a linha que casou e quem entrou por ela. Tarefa com responsável
    // e sem ninguém na linha aparece como `(ninguém)`, que é o caso que a grade
    // tem de explicar — e não um campo em branco, que se lê como "não sei".
    for (const nomeDaLinha of no.linhas ?? []) {
      linha.append(elemento('span', { classe: 'cu-chip', texto: nomeDaLinha }));
    }
    if ((no.linhas ?? []).length > 0) {
      const pessoas = no.pessoas ?? [];
      linha.append(
        elemento('span', {
          classe: pessoas.length === 0 ? 'cu-pessoas cu-vazio' : 'cu-pessoas',
          texto: pessoas.length === 0 ? '(ninguém)' : pessoas.join(', '),
        }),
      );
    }
    if ((no.checklists ?? 0) > 0) {
      linha.append(
        elemento('span', {
          classe: 'cu-fraco',
          texto: `${no.checklists} checklist(s), ${no.itens_de_checklist ?? 0} item(ns)`,
        }),
      );
    }
    lista.append(linha);
  }
  return lista;
}

/**
 * O bloco de aplicar: o botão, o que falta para ele funcionar, e o aviso de
 * plano trocado.
 *
 * Sem `destino` o `aplicar` **não tem como ser chamado** — ele é obrigatório lá,
 * e com razão: é o que decide em que space a lista nasce. Então o botão fica
 * desligado dizendo o que preencher, em vez de falhar no clique.
 */
function acao(p: Plano): HTMLElement {
  const bloco = elemento('div', { classe: 'cu-acao' });

  if (planoMudou) {
    bloco.append(
      elemento('div', {
        classe: 'cu-aviso',
        texto:
          'O plano mudou desde a abertura desta dash: o `plan_hash` é outro. O botão aplica o plano ' +
          'que está na tela agora — confira a árvore antes.',
      }),
    );
  }

  if (p.destino === undefined) {
    bloco.append(
      elemento('div', {
        classe: 'cu-fraco',
        texto:
          'Para aplicar é preciso um destino: rode `planejar` de novo com `destino: space:<id>` ' +
          '(ou `folder:<id>`), que é conferido contra a allowlist de escrita.',
      }),
    );
    return bloco;
  }

  const frase = confirmando
    ? `Confirmar: criar ${p.total_de_tarefas} tarefas em ${p.destino}`
    : `Aplicar no ClickUp (${p.custo.requisicoes} requisições)`;
  bloco.append(
    botao(
      frase,
      (b) => {
        if (!confirmando) {
          confirmando = true;
          desenhar();
          return Promise.resolve();
        }
        return aplicar(b, p);
      },
      confirmando ? 'cu-botao cu-botao-perigo' : 'cu-botao',
    ),
  );
  if (!confirmando) {
    bloco.append(
      elemento('div', {
        classe: 'cu-fraco',
        texto:
          'São dois toques: o primeiro mostra o que vai ser criado, o segundo cria. Nada aqui apaga nada.',
      }),
    );
  }
  return bloco;
}

function botao(
  rotulo: string,
  aoClicar: (b: HTMLButtonElement) => Promise<void>,
  classe = 'cu-botao',
): HTMLElement {
  const b = elemento('button', { classe, texto: rotulo }) as HTMLButtonElement;
  b.addEventListener('click', () => {
    void aoClicar(b);
  });
  return b;
}

/**
 * Replaneja pelo `callServerTool` — é como a dash pede o detalhe que a resposta
 * inicial não trouxe (§3.2: primeira página e agregado vêm na abertura).
 *
 * As variáveis de origem `argumento` voltam na chamada porque sem elas um
 * template que exige `numero` recusaria; as outras o servidor resolve de novo
 * pelas mesmas cinco camadas e chega no mesmo valor. Se mesmo assim o
 * `plan_hash` vier diferente, alguma coisa mudou no cadastro — e aí a tela diz,
 * em vez de aplicar um plano que ninguém revisou.
 */
async function replanejar(b: HTMLButtonElement, limite: number): Promise<void> {
  if (app === undefined || plano === undefined) return;
  const antes = plano;
  b.disabled = true;
  try {
    const resultado = await app.callServerTool({
      name: 'planejar',
      arguments: {
        template: antes.template,
        ...(antes.selo === undefined ? {} : { selo: antes.selo }),
        ...(antes.destino === undefined ? {} : { destino: antes.destino }),
        start: antes.start,
        limite,
        vars: varsDeArgumento(antes),
      },
    });
    const novo = estruturado<Plano>(resultado);
    if (novo === undefined) throw new Error(`o planejar não devolveu plano:\n${texto(resultado)}`);
    planoMudou = novo.plan_hash !== antes.plan_hash;
    confirmando = false;
    plano = novo;
    desenhar();
  } catch (erro) {
    recado = { tom: 'erro', frase: erro instanceof Error ? erro.message : String(erro) };
    b.disabled = false;
    desenhar();
  }
}

function varsDeArgumento(p: Plano): Record<string, string> {
  return Object.fromEntries(
    Object.entries(p.variaveis)
      .filter(([, v]) => v.origem === 'argumento')
      .map(([nome, v]) => [nome, v.valor]),
  );
}

/**
 * Aplica. `aguardar_segundos: 0` de propósito: a espera dentro da chamada (▲13)
 * existe para quem acompanha por texto; aqui o acompanhamento é a dash de
 * execução (4.3), e segurar o `callServerTool` por minutos deixaria o iframe
 * sem resposta e sem como mostrar progresso.
 */
async function aplicar(b: HTMLButtonElement, p: Plano): Promise<void> {
  if (app === undefined || p.destino === undefined) return;
  b.disabled = true;
  b.textContent = 'Aplicando…';
  try {
    const resultado = await app.callServerTool({
      name: 'aplicar',
      arguments: {
        template: p.template,
        destino: p.destino,
        plan_hash: p.plan_hash,
        confirmar: true,
        aguardar_segundos: 0,
        ...(p.selo === undefined ? {} : { selo: p.selo }),
        start: p.start,
        vars: varsDeArgumento(p),
      },
    });
    const saida = estruturado<Aplicacao>(resultado);
    if (saida === undefined) throw new Error(`o aplicar não devolveu nada:\n${texto(resultado)}`);
    recado = saida.iniciada
      ? {
          tom: 'sucesso',
          frase:
            `Execução ${saida.execucao_id} iniciada em ${saida.destino}: ` +
            `${saida.requisicoes_previstas} requisições, ~${saida.estimativa}. ` +
            'Acompanhe com `status_execucao`.',
        }
      : {
          tom: 'erro',
          frase:
            saida.motivo ??
            `Não começou${saida.na_fila_atras_de === undefined ? '' : `: há ${saida.na_fila_atras_de} na frente`}.`,
        };
  } catch (erro) {
    recado = { tom: 'erro', frase: erro instanceof Error ? erro.message : String(erro) };
  }
  confirmando = false;
  desenhar();
}

try {
  app = await conectar({
    nome: 'plano',
    aoReceberResultado: (resultado) => {
      const recebido = estruturado<Plano>(resultado);
      if (recebido === undefined) {
        mostrarErro(raiz, new Error(`resultado sem plano:\n${texto(resultado)}`));
        return;
      }
      plano = recebido;
      confirmando = false;
      planoMudou = false;
      desenhar();
    },
  });
  desenhar();
} catch (erro) {
  mostrarErro(raiz, erro);
}
