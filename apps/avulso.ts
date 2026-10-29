/*
 * A dash do `planejar_avulso` — fase 4c.
 *
 * Como a do `plano`, ela lê o `structuredContent` e **nunca** o texto: por
 * `ontoolresult` o texto é o próprio estruturado em JSON (medido em 27/10/2026),
 * então tela montada a partir dele mostraria JSON cru na primeira abertura e
 * prosa no clique do botão. Quem recupera o estruturado do texto ao reabrir a
 * conversa é a ponte, uma vez, para todas as views (§P8d).
 *
 * A ordem da tela é a da decisão, e é a mesma do texto (§3.4): **custo
 * primeiro**, depois onde vai nascer, depois a árvore — que é onde se revisa o
 * casamento por "contém" (armadilha 2) e o vencimento derivado da mãe — e por
 * último o que ficou sem responsável, que é a decisão que sobra para alguém.
 *
 * O botão é de dois toques, pelo mesmo motivo da dash do `plano`: num iframe um
 * clique sem volta cria tarefa no ClickUp, e este servidor não tem ferramenta
 * que apague nada em nenhuma versão do escopo. E ele confirma com o **pedido
 * ecoado** mais o `plan_hash` — os mesmos argumentos que produziram esta tela,
 * já com as datas resolvidas, para que o que vai ser criado seja o que está
 * escrito aqui.
 */
import type { App } from '@modelcontextprotocol/ext-apps';
import './comum/tokens.css';
import { conectar, elemento, estruturado, mostrarErro, texto } from './comum/ponte.ts';

/** Um nó da árvore, achatado — o espelho do `NO` do servidor. */
interface No {
  readonly nome: string;
  readonly profundidade: number;
  readonly due_date?: string;
  readonly descricao?: boolean;
  readonly linhas?: readonly string[];
  readonly pessoas?: readonly string[];
}

/** O pedido resolvido que a resposta ecoa — é com ele que o botão confirma. */
interface Pedido {
  readonly destino: string;
  readonly lista?: string;
  readonly selo?: string;
  readonly tarefa: TarefaDoPedido;
}

interface TarefaDoPedido {
  readonly nome: string;
  readonly descricao?: string;
  readonly vence_em?: string;
  readonly vence_em_dias?: number;
  readonly responsaveis?: readonly string[];
  readonly subtarefas?: readonly TarefaDoPedido[];
}

interface Avulso {
  readonly pedido: Pedido;
  readonly plan_hash: string;
  readonly destino: string;
  readonly lista: string;
  readonly lista_ja_existe: boolean;
  readonly selo?: string;
  readonly total_de_tarefas: number;
  readonly subtarefas: number;
  readonly primeira_data?: string;
  readonly ultima_data?: string;
  readonly tarefas: readonly No[];
  readonly sem_responsavel: readonly string[];
  readonly custo: {
    readonly requisicoes: number;
    readonly estimativa: string;
    readonly segundos: number;
    readonly teto_por_minuto: number;
  };
  readonly avisos: readonly string[];
  readonly aplicou: boolean;
  readonly execucao_id?: number;
  readonly iniciada?: boolean;
  readonly terminou?: boolean;
  readonly esperou_segundos?: number;
  readonly na_fila_atras_de?: number;
  readonly motivo?: string;
}

function raizDaTela(): HTMLElement {
  const no = document.getElementById('raiz');
  if (no === null) throw new Error('o HTML da dash de avulso perdeu o #raiz');
  return no;
}

const raiz = raizDaTela();

let app: App | undefined;
let avulso: Avulso | undefined;
/** O segundo toque do botão — vira `true` no primeiro. */
let confirmando = false;
let recado: { readonly tom: 'sucesso' | 'erro'; readonly frase: string } | undefined;

/*
 * As datas, com a armadilha 4 do lado do navegador: `new Date('2026-11-08')` é
 * meia-noite **UTC**, e em `America/Sao_Paulo` isso é o dia 7 às 21h — a tela
 * mostraria o dia anterior ao que o ClickUp vai gravar. Montar pelos componentes
 * é o que `new Date(ano, mês, dia)` interpreta como local.
 */
const SEMANA = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });

function diaLocal(iso: string): Date {
  const [ano, mes, dia] = iso.split('-').map(Number);
  return new Date(ano ?? 1970, (mes ?? 1) - 1, dia ?? 1);
}

/** `2026-11-08` → `08/11 dom`. O ISO completo vai na dica, que é onde o ano cabe. */
function diaLegivel(iso: string): string {
  const semana = SEMANA.format(diaLocal(iso)).replace('.', '');
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)} ${semana}`;
}

function desenhar(): void {
  if (avulso === undefined) {
    raiz.replaceChildren(
      elemento('h1', { texto: 'Tarefa avulsa' }),
      elemento('p', { classe: 'cu-fraco', texto: 'Esperando o resultado do planejar_avulso…' }),
    );
    return;
  }
  const a = avulso;
  const quadro = elemento('div');

  // 1. O custo, na linha de cima — é o número com que se decide (§8.2).
  quadro.append(
    elemento('div', {
      classe: 'cu-custo',
      filhos: [
        elemento('strong', { texto: `${a.custo.requisicoes} requisições` }),
        elemento('span', { texto: ` · ~${a.custo.estimativa} a ${a.custo.teto_por_minuto}/min` }),
        elemento('div', {
          classe: 'cu-fraco',
          texto: a.lista_ja_existe
            ? 'A lista já existe: nenhuma lista é criada e os status dela não são tocados.'
            : 'Uma lista nova vai ser criada neste destino.',
        }),
      ],
    }),
  );

  // 2. O que vai ser criado, e onde.
  quadro.append(
    elemento('h1', { texto: a.pedido.tarefa.nome }),
    elemento('div', {
      classe: 'cu-fraco',
      texto:
        `${a.lista_ja_existe ? 'na lista' : 'lista nova'} "${a.lista}" · ${a.destino}` +
        `${a.selo === undefined ? ' · sem selo' : ` · selo ${a.selo}`} · ` +
        `plan_hash ${a.plan_hash.slice(0, 16)}…`,
      dica: `plan_hash completo: ${a.plan_hash}`,
    }),
  );

  if (a.pedido.tarefa.descricao !== undefined) {
    quadro.append(elemento('div', { classe: 'cu-cartao', texto: a.pedido.tarefa.descricao }));
  }

  quadro.append(
    elemento('div', {
      classe: 'cu-numeros',
      filhos: [
        numero(String(a.total_de_tarefas), 'tarefas'),
        numero(`1 + ${a.subtarefas}`, 'mãe + subtarefas'),
        ...(a.sem_responsavel.length === 0
          ? []
          : [numero(String(a.sem_responsavel.length), 'sem responsável')]),
        ...(a.primeira_data === undefined
          ? []
          : [
              numero(
                a.primeira_data === a.ultima_data
                  ? diaLegivel(a.primeira_data)
                  : `${diaLegivel(a.primeira_data)} → ${diaLegivel(a.ultima_data ?? a.primeira_data)}`,
                'vencimentos',
              ),
            ]),
      ],
    }),
  );

  for (const aviso of a.avisos) {
    quadro.append(elemento('div', { classe: 'cu-aviso', texto: `aviso: ${aviso}` }));
  }

  // 3. A árvore. É a parte que se revisa, e vem inteira: um pedido pontual não
  //    tem 124 tarefas para truncar.
  quadro.append(secao('Mãe e subtarefas', arvore(a.tarefas)));

  // 4. As que ficaram sem ninguém — listadas, nunca omitidas.
  if (a.sem_responsavel.length > 0) {
    const chips = elemento('div', { classe: 'cu-chips' });
    for (const nome of a.sem_responsavel) {
      chips.append(elemento('span', { classe: 'cu-chip', texto: nome }));
    }
    quadro.append(
      secao(
        `Sem responsável (${a.sem_responsavel.length})`,
        chips,
        'Nenhuma linha da grade do selo casou com o nome delas. O casamento é por "contém": ' +
          'renomeie para conter o nome da linha, ou passe `responsaveis` nessas tarefas.',
      ),
    );
  }

  // 5. O botão, ou o que a execução disse.
  quadro.append(acao(a));
  if (recado !== undefined) {
    quadro.append(
      elemento('div', { classe: recado.tom === 'erro' ? 'cu-erro' : 'cu-ok', texto: recado.frase }),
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
 *
 * A mãe (profundidade 0) ganha a marca de **vencimento derivado** quando ela não
 * declarou data própria: o vencimento dela é o mais tardio das filhas, e isso é
 * uma regra que surpreende quem não a conhece — melhor dita na tela que
 * descoberta no ClickUp.
 */
function arvore(nos: readonly No[]): HTMLElement {
  const lista = elemento('div', { classe: 'cu-arvore' });
  const maeDeclarouData = avulso?.pedido.tarefa.vence_em !== undefined;

  for (const no of nos) {
    const linha = elemento('div', { classe: 'cu-no' });
    linha.style.paddingLeft = `calc(${no.profundidade} * var(--cu-esp-3))`;
    linha.append(elemento('span', { classe: 'cu-nome', texto: no.nome }));

    if (no.due_date !== undefined) {
      const derivado = no.profundidade === 0 && !maeDeclarouData;
      linha.append(
        elemento('span', {
          classe: 'cu-data',
          texto: `vence ${diaLegivel(no.due_date)}${derivado ? ' (derivado)' : ''}`,
          dica: derivado
            ? `${no.due_date} — a mãe não declarou vencimento, então ela vence com a última filha`
            : no.due_date,
        }),
      );
    }

    // Por tarefa: a linha que casou e quem entrou por ela. `(explícito)` é a
    // atribuição que veio da chamada e ganhou da grade.
    for (const nomeDaLinha of no.linhas ?? []) {
      linha.append(elemento('span', { classe: 'cu-chip', texto: nomeDaLinha }));
    }
    const pessoas = no.pessoas ?? [];
    linha.append(
      elemento('span', {
        classe: pessoas.length === 0 ? 'cu-pessoas cu-vazio' : 'cu-pessoas',
        texto: pessoas.length === 0 ? '(sem responsável)' : pessoas.join(', '),
      }),
    );

    if (no.descricao === true) {
      linha.append(elemento('span', { classe: 'cu-fraco', texto: 'com descrição' }));
    }
    lista.append(linha);
  }
  return lista;
}

/**
 * O bloco de confirmar — ou o que a execução disse, quando esta resposta já é a
 * de uma criação.
 */
function acao(a: Avulso): HTMLElement {
  const bloco = elemento('div', { classe: 'cu-acao' });

  if (a.aplicou) {
    bloco.append(
      elemento('div', {
        classe: 'cu-ok',
        texto:
          `Criado. Execução #${a.execucao_id ?? '?'}` +
          `${a.terminou === true ? ' terminou' : ' ainda está rodando'}. ` +
          'Acompanhe com `status_execucao`.',
      }),
    );
    return bloco;
  }

  if (a.iniciada === false) {
    bloco.append(elemento('div', { classe: 'cu-aviso', texto: a.motivo ?? 'Não começou.' }));
    return bloco;
  }

  const frase = confirmando
    ? `Confirmar: criar ${a.total_de_tarefas} tarefa(s) em ${a.destino}`
    : `Criar no ClickUp (${a.custo.requisicoes} requisições)`;
  bloco.append(
    botao(
      frase,
      (b) => {
        if (!confirmando) {
          confirmando = true;
          desenhar();
          return Promise.resolve();
        }
        return criar(b, a);
      },
      confirmando ? 'cu-botao cu-botao-perigo' : 'cu-botao',
    ),
  );
  if (!confirmando) {
    bloco.append(
      elemento('div', {
        classe: 'cu-fraco',
        texto:
          'São dois toques: o primeiro mostra o que vai ser criado, o segundo cria. Nada aqui ' +
          'apaga nada, e a criação vai com este `plan_hash` — o que está na tela é o que vai ser criado.',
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
 * Confirma, chamando a **mesma** ferramenta com o pedido ecoado mais o
 * `plan_hash`.
 *
 * `aguardar_segundos: 0` de propósito: a espera dentro da chamada (▲13) existe
 * para quem acompanha por texto, e segurar o `callServerTool` deixaria o iframe
 * sem resposta. Uma tarefa avulsa custa poucas requisições, então o fim chega
 * rápido de qualquer jeito — e quem quer o detalhe de cada escrita tem o
 * `status_execucao`.
 */
async function criar(b: HTMLButtonElement, a: Avulso): Promise<void> {
  if (app === undefined) return;
  b.disabled = true;
  b.textContent = 'Criando…';
  try {
    const resultado = await app.callServerTool({
      name: 'planejar_avulso',
      arguments: {
        destino: a.pedido.destino,
        ...(a.pedido.lista === undefined ? {} : { lista: a.pedido.lista }),
        ...(a.pedido.selo === undefined ? {} : { selo: a.pedido.selo }),
        tarefa: a.pedido.tarefa,
        confirmar: true,
        plan_hash: a.plan_hash,
        aguardar_segundos: 0,
      },
    });
    const saida = estruturado<Avulso>(resultado);
    if (saida === undefined) throw new Error(`o planejar_avulso não devolveu nada:\n${texto(resultado)}`);
    avulso = saida;
    recado = saida.aplicou
      ? {
          tom: 'sucesso',
          frase: `Execução #${saida.execucao_id ?? '?'} em ${saida.destino}: ${saida.custo.requisicoes} requisições.`,
        }
      : { tom: 'erro', frase: saida.motivo ?? 'Não começou, e a resposta não disse por quê.' };
  } catch (erro) {
    recado = { tom: 'erro', frase: erro instanceof Error ? erro.message : String(erro) };
  }
  confirmando = false;
  desenhar();
}

try {
  app = await conectar({
    nome: 'avulso',
    aoReceberResultado: (resultado) => {
      const recebido = estruturado<Avulso>(resultado);
      if (recebido === undefined) {
        mostrarErro(raiz, new Error(`resultado sem pedido:\n${texto(resultado)}`));
        return;
      }
      avulso = recebido;
      confirmando = false;
      recado = undefined;
      desenhar();
    },
  });
  desenhar();
} catch (erro) {
  mostrarErro(raiz, erro);
}
