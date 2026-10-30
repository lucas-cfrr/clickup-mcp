/**
 * Fase 4d, a borda: **o que a ferramenta recusa, e o que ela escreve.**
 *
 * As asserções aqui não são sobre formato de resposta — são sobre as quatro
 * decisões que impedem esta ferramenta de virar notificação em massa:
 *
 * 1. **Sem recorte é recusa**, e os dois recortes juntos também. Não existe
 *    chamada ampla por omissão numa ferramenta que notifica gente.
 * 2. **A allowlist é literal** (4c): `space:X` liberado não autoriza `list:Y`
 *    dentro de `X`, e a prévia passa pela MESMA recusa que a escrita — prévia
 *    que lista o que `cobrar` vai negar é prévia que promete o que não cumpre.
 * 3. **Uma cobrança por tarefa, para sempre**, com `incerto` consumindo o teto.
 * 4. **`max_cobrancas` recusa, não corta.** E a frase da recusa diz quantas
 *    casaram e como estreitar.
 *
 * E as duas frases: a que impede o modelo de cobrar sozinho (o corolário de
 * 29/10/2026, que já custou uma criação que ninguém viu) e a que diz que a
 * notificação **não foi conferida** — nunca "cobrado" sem base. Frase que decide
 * comportamento do produto não tem tipo nem compilador, então a guarda é teste.
 */
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarCliente, ErroDoClickUp } from '../src/core/clickup/client.ts';
import { postarComentario } from '../src/core/clickup/comentarios.ts';
import { TETO_DE_PAGINAS } from '../src/core/clickup/tarefas.ts';
import { ehErroEsperado } from '../src/core/erros.ts';
import { cobranca, comoTexto, MAX_COBRANCAS_PADRAO } from '../src/mcp/tools/cobranca.ts';
import type { Contexto } from '../src/mcp/tools/consultar_status.ts';
import { ambienteDeTeste, bancoDeTeste, inserirCobranca } from './ajuda.ts';
import { buscadorDeRoteiro, clienteFalso, resposta, relogioFalso } from './ajuda-clickup.ts';

/** O space do selo `teste`, que é também o único destino liberado por padrão. */
const SPACE = '90177957205';
const LISTA = '777';
const OUTRA_LISTA = '888';

/** Montado por componente, para ser o dia local certo (armadilha 4). */
const AGORA_MS = new Date(2026, 10, 15, 10, 0, 0).getTime();
const dia = (ano: number, mes: number, d: number) => new Date(ano, mes, d, 12, 0, 0).getTime();

interface Crua {
  readonly id: string;
  readonly name: string;
  readonly due_date: string;
  readonly status: { readonly status: string; readonly type: string };
  readonly space: { readonly id: string };
  readonly list: { readonly id: string; readonly name: string };
  readonly folder?: { readonly id: string };
  readonly parent: string | null;
  readonly assignees: readonly { readonly id: number; readonly username: string }[];
}

function crua(partes: Partial<Crua> & { readonly id: string }): Crua {
  return {
    name: `tarefa ${partes.id}`,
    // Vencida em 25/10, há 21 dias: atrasada em qualquer corte destes testes **e**
    // dentro da janela padrão de leitura (30 dias). A fixture antiga vencia há 45
    // dias e só voltava porque o `clienteDeTarefas` ignora os filtros de
    // servidor — da API real ela não viria, e o caso passava afirmando o que não
    // aconteceria em produção.
    due_date: String(dia(2026, 9, 25)),
    status: { status: 'to do', type: 'open' },
    space: { id: SPACE },
    list: { id: LISTA, name: 'Produção' },
    parent: null,
    assignees: [{ id: 101, username: 'Lucas Ferreira' }],
    ...partes,
  };
}

/**
 * Cliente que pagina e **ignora os filtros de recorte** do servidor, de
 * propósito: é o pior caso da 4d.0 (o endpoint não aceitar `list_ids[]`), e é
 * sob ele que o filtro local tem de garantir que `list:X` não cobre tarefa de
 * outra lista. Com o filtro de servidor funcionando, o resultado é o mesmo e a
 * diferença é só quantas páginas foram lidas.
 */
function clienteDeTarefas(tarefas: readonly Crua[], opcoes: { readonly ultima?: boolean } = {}) {
  return clienteFalso((caminho, metodo) => {
    if (caminho === '/team' || caminho.startsWith('/team?')) return { teams: [{ id: '9013' }] };
    if (caminho.includes('/comment')) {
      return metodo === 'POST' ? { id: 'novo-comentario' } : { comments: [] };
    }
    const pagina = Number(new URL(`http://x${caminho}`).searchParams.get('page') ?? 0);
    const fatia = tarefas.slice(pagina * 100, (pagina + 1) * 100);
    return { tasks: fatia, last_page: opcoes.ultima === false ? false : fatia.length < 100 };
  });
}

/**
 * O mesmo cliente, mas **respeitando `due_date_gt`/`due_date_lt`** — que é o que
 * a API real faz.
 *
 * Ele existe porque o `clienteDeTarefas` ignora os filtros de servidor de
 * propósito, e sob ele a janela de leitura some como variável: a versão anterior
 * da fórmula (`max(30, corte)`) punha o piso da leitura no mesmo dia que o corte
 * da seleção e devolvia ZERO candidatas a partir de `corte: 30` — e nenhum teste
 * que ignorasse a janela conseguiria ver isso.
 */
function clienteComJanela(tarefas: readonly Crua[]) {
  return clienteFalso((caminho, metodo) => {
    if (caminho === '/team' || caminho.startsWith('/team?')) return { teams: [{ id: '9013' }] };
    if (caminho.includes('/comment')) {
      return metodo === 'POST' ? { id: 'novo-comentario' } : { comments: [] };
    }
    const q = new URL(`http://x${caminho}`).searchParams;
    const de = Number(q.get('due_date_gt'));
    const ate = Number(q.get('due_date_lt'));
    const dentro = tarefas.filter((t) => Number(t.due_date) > de && Number(t.due_date) < ate);
    return { tasks: dentro, last_page: true };
  });
}

let banco: ReturnType<typeof bancoDeTeste>;

const contexto = (cliente: unknown, db: DatabaseSync, escopo?: readonly { tipo: string; id: string }[]) =>
  ({
    ambiente: ambienteDeTeste(
      escopo === undefined
        ? {}
        : { escopoDeEscrita: escopo as { tipo: 'space' | 'folder' | 'list'; id: string }[] },
    ),
    db,
    cliente: cliente as Contexto['cliente'],
    tokenFp: 'fp-de-teste',
    agoraMs: AGORA_MS,
  }) satisfies Contexto;

const frase = async (fn: () => Promise<unknown>): Promise<string> => {
  try {
    await fn();
  } catch (erro) {
    if (ehErroEsperado(erro)) return erro.frase;
    throw erro;
  }
  throw new Error('a chamada não recusou');
};

beforeEach(() => {
  banco = bancoDeTeste();
});
afterEach(() => banco.fechar());

describe('o recorte: destino OU selo, exatamente um', () => {
  it('sem nenhum dos dois é RECUSA, listando os selos com space', async () => {
    const texto = await frase(() => cobranca(contexto(clienteDeTarefas([]), banco.db), {}));
    expect(texto).toMatch(/informe `destino` ou `selo`/);
    expect(texto).toMatch(/não tem recorte padrão/);
    expect(texto).toContain('teste');
  });

  it('os dois juntos também recusa: o recorte é um', async () => {
    const texto = await frase(() =>
      cobranca(contexto(clienteDeTarefas([]), banco.db), { selo: 'teste', destino: `space:${SPACE}` }),
    );
    expect(texto).toMatch(/não os dois/);
  });

  it('`selo` resolve pelo cadastro em git, e nenhuma requisição sai antes disso', async () => {
    const cliente = clienteDeTarefas([crua({ id: 'a' })]);
    const r = await cobranca(contexto(cliente, banco.db), { selo: 'teste' });
    expect(r.recorte).toBe(`space:${SPACE}`);
    expect(r.selo).toBe('teste');
    expect(r.candidatas.map((x) => x.task_id)).toEqual(['a']);
  });

  it('selo que não existe recusa com a lista do cadastro', async () => {
    const texto = await frase(() =>
      cobranca(contexto(clienteDeTarefas([]), banco.db), { selo: 'inexistente' }),
    );
    expect(texto).toMatch(/não existe selo 'inexistente'/);
  });
});

describe('a allowlist é a da 4c, e literal', () => {
  it('`list:Y` é recusado quando o liberado é `space:X` — mesmo com Y dentro de X', async () => {
    const texto = await frase(() =>
      cobranca(contexto(clienteDeTarefas([]), banco.db), { destino: `list:${LISTA}` }),
    );
    expect(texto).toMatch(/não é permitido por este processo/);
    expect(texto).toContain(`space:${SPACE}`);
  });

  it('a PRÉVIA passa pela mesma recusa que a escrita', async () => {
    // Quem chama `planejar_cobranca` chega aqui com `confirmar: false`.
    const texto = await frase(() =>
      cobranca(contexto(clienteDeTarefas([]), banco.db), {
        destino: `list:${LISTA}`,
        confirmar: false,
      }),
    );
    expect(texto).toMatch(/não é permitido/);
  });
});

describe('`list:X` cobra só as tarefas daquela lista', () => {
  it('tarefa de outra lista do MESMO space não entra', async () => {
    const cliente = clienteDeTarefas([
      crua({ id: 'dentro' }),
      crua({ id: 'fora', list: { id: OUTRA_LISTA, name: 'Outra' } }),
    ]);
    const r = await cobranca(contexto(cliente, banco.db, [{ tipo: 'list', id: LISTA }]), {
      destino: `list:${LISTA}`,
    });
    expect(r.candidatas.map((x) => x.task_id)).toEqual(['dentro']);
  });

  it('o recorte vai também na query, para o servidor filtrar antes de paginar', async () => {
    const cliente = clienteDeTarefas([crua({ id: 'dentro' })]);
    await cobranca(contexto(cliente, banco.db, [{ tipo: 'list', id: LISTA }]), {
      destino: `list:${LISTA}`,
    });
    const varredura = cliente.caminhos.find((c) => c.includes('/task?')) ?? '';
    expect(varredura).toContain(`list_ids%5B%5D=${LISTA}`);
    // Sem space nenhum: um `list:` não sabe (e não precisa saber) o space dele.
    expect(varredura).not.toContain('space_ids');
  });

  it('`folder:X` varre tudo dentro da pasta, e nada de fora', async () => {
    const cliente = clienteDeTarefas([
      crua({ id: 'na-pasta', folder: { id: '555' } }),
      crua({ id: 'noutra-pasta', folder: { id: '556' } }),
    ]);
    const r = await cobranca(contexto(cliente, banco.db, [{ tipo: 'folder', id: '555' }]), {
      destino: 'folder:555',
    });
    expect(r.candidatas.map((x) => x.task_id)).toEqual(['na-pasta']);
  });
});

describe('o `corte` estica a janela, e o teto recusa', () => {
  it('o padrão cobra o que venceu ontem, e não o que vence hoje (30/10/2026)', async () => {
    const cliente = clienteDeTarefas([
      crua({ id: 'ontem', due_date: String(dia(2026, 10, 14)) }),
      crua({ id: 'hoje', due_date: String(dia(2026, 10, 15)) }),
    ]);
    const r = await cobranca(contexto(cliente, banco.db), { selo: 'teste' });
    expect(r.corte_dias).toBe(0);
    expect(r.candidatas.map((x) => x.task_id)).toEqual(['ontem']);
  });

  it('`corte: 15` continua querendo dizer 16 dias ou mais', async () => {
    const cliente = clienteDeTarefas([
      crua({ id: 'quinze', due_date: String(dia(2026, 9, 31)) }),
      crua({ id: 'dezesseis', due_date: String(dia(2026, 9, 30)) }),
    ]);
    const r = await cobranca(contexto(cliente, banco.db), { selo: 'teste', corte: 15 });
    expect(r.candidatas.map((x) => x.task_id)).toEqual(['dezesseis']);
    expect(comoTexto(r)).toMatch(/vencida há exatamente 15 dias não entra, só a partir de 16 dias/);
  });

  it('a janela de leitura é `corte` + 30, e NÃO `max(30, corte)`', async () => {
    // `max(30, corte)` punha o piso da leitura no mesmo dia que o corte da
    // seleção: a varredura só trazia o que venceu DEPOIS do começo da janela, a
    // seleção só guardava o que venceu ANTES do corte, e a partir de `corte: 30`
    // as duas condições eram mutuamente exclusivas — zero candidatas, qualquer
    // que fosse o acervo. O cliente aqui respeita a janela, que é o que faz este
    // caso ver a diferença.
    const cliente = clienteComJanela([crua({ id: 'ha-45-dias', due_date: String(dia(2026, 9, 1)) })]);
    const r = await cobranca(contexto(cliente, banco.db), { selo: 'teste', corte: 30 });
    expect(r.janela_dias).toBe(60);
    expect(r.candidatas.map((x) => x.task_id)).toEqual(['ha-45-dias']);
  });

  it('`corte: 60` lê 90 dias para trás: corte maior quer janela maior', async () => {
    const antiga = crua({ id: 'antiga', due_date: String(dia(2026, 8, 20)) });
    const cliente = clienteComJanela([antiga]);
    const r = await cobranca(contexto(cliente, banco.db), { selo: 'teste', corte: 60 });
    expect(r.janela_dias).toBe(90);
    expect(r.corte_dias).toBe(60);
    // Vencida há 56 dias: foi LIDA (está na janela de 90), e ficou fora do corte
    // de 60 — que é a diferença entre "não entrou" e "não foi nem lida".
    expect(r.lidas).toBe(1);
    expect(r.candidatas).toEqual([]);
  });

  it('`janela_dias` alarga a leitura, e o texto diz o que a janela não alcança', async () => {
    // Vencida há 100 dias: fora da janela padrão (30), dentro de uma de 120.
    const muitoAntiga = crua({ id: 'centenaria', due_date: String(dia(2026, 7, 7)) });
    const cliente = clienteComJanela([muitoAntiga]);

    const padrao = await cobranca(contexto(cliente, banco.db), { selo: 'teste' });
    expect(padrao.janela_dias).toBe(30);
    expect(padrao.candidatas).toEqual([]);
    // O silêncio é o modo de falha, então o texto fala dele.
    expect(comoTexto(padrao)).toMatch(/vencida há mais de 30 dias NÃO foi lida/i);

    const larga = await cobranca(contexto(cliente, banco.db), { selo: 'teste', janela_dias: 120 });
    expect(larga.candidatas.map((x) => x.task_id)).toEqual(['centenaria']);
  });

  it('janela menor ou igual ao corte é RECUSA, não zero candidatas em silêncio', async () => {
    const texto = await frase(() =>
      cobranca(contexto(clienteComJanela([crua({ id: 'a' })]), banco.db), {
        selo: 'teste',
        corte: 30,
        janela_dias: 30,
      }),
    );
    expect(texto).toMatch(/não alcança nada vencido há mais de 30 dias/);
    expect(texto).toMatch(/janela_dias` maior que 30/);
  });

  it('`corte` acima de 90 é recusa, e a frase manda para a dash de status', async () => {
    const texto = await frase(() =>
      cobranca(contexto(clienteDeTarefas([]), banco.db), { selo: 'teste', corte: 120 }),
    );
    expect(texto).toMatch(/passa do teto de 90/);
    expect(texto).toMatch(/acervo histórico/);
  });

  it('a recusa do teto conta o recorte de verdade, e manda estreitar a JANELA', async () => {
    // Dois defeitos da mesma frase: ela interpolava `spaceIds.length` sempre, e
    // os recortes por lista da 4d passam `spaceIds: []` — dava "6 páginas para 0
    // space(s)", que se lê como defeito na mensagem que explica a recusa. E a
    // dica mandava aumentar o `corte`, que ALARGA a janela e pede mais páginas.
    const muitas = Array.from({ length: 100 * (TETO_DE_PAGINAS + 1) }, (_, i) => crua({ id: `t${i}` }));
    const cliente = clienteDeTarefas(muitas, { ultima: false });
    const texto = await frase(() =>
      cobranca(contexto(cliente, banco.db, [{ tipo: 'list', id: LISTA }]), { destino: `list:${LISTA}` }),
    );
    expect(texto).toContain('1 lista(s)');
    expect(texto).not.toContain('0 space(s)');
    expect(texto).toMatch(/`janela_dias` menor/);
    expect(texto).toMatch(/`corte` maior ALARGA a janela/);
  });

  it('acervo grande: a recusa do teto de páginas cita o RECORTE pedido', async () => {
    const muitas = Array.from({ length: 100 * (TETO_DE_PAGINAS + 1) }, (_, i) => crua({ id: `t${i}` }));
    const cliente = clienteDeTarefas(muitas, { ultima: false });
    const texto = await frase(() => cobranca(contexto(cliente, banco.db), { selo: 'teste' }));
    expect(texto).toMatch(/passou de 7 páginas/);
    expect(texto).toContain(`o recorte pedido foi \`space:${SPACE}\``);
    // O ▲16 continua dito: mais páginas não é a resposta.
    expect(texto).toMatch(/acervo histórico passa a morar/);
  });
});

describe('o teto de UMA cobrança por tarefa', () => {
  it('tarefa já cobrada aparece como pulada, com a data, e não entra nas candidatas', async () => {
    inserirCobranca(banco.db, { task_id: 'velha', at: '2026-11-01T12:00:00.000Z' });
    const cliente = clienteDeTarefas([crua({ id: 'velha' }), crua({ id: 'nova' })]);
    const r = await cobranca(contexto(cliente, banco.db), { selo: 'teste' });

    expect(r.candidatas.map((x) => x.task_id)).toEqual(['nova']);
    expect(r.puladas).toEqual([
      { task_id: 'velha', nome: 'tarefa velha', motivo: 'já cobrada em 2026-11-01' },
    ]);
    expect(comoTexto(r)).toMatch(/UMA cobrança por tarefa, para sempre/);
  });

  it('`incerto` consome o teto; `erro` não', async () => {
    inserirCobranca(banco.db, { task_id: 'incerta', estado: 'incerto', comment_id: null, http: 500 });
    inserirCobranca(banco.db, { task_id: 'com-erro', estado: 'erro', comment_id: null, http: 400 });
    const cliente = clienteDeTarefas([crua({ id: 'incerta' }), crua({ id: 'com-erro' })]);
    const r = await cobranca(contexto(cliente, banco.db), { selo: 'teste' });

    expect(r.candidatas.map((x) => x.task_id)).toEqual(['com-erro']);
    expect(r.puladas[0]?.task_id).toBe('incerta');
    expect(r.puladas[0]?.motivo).toMatch(/incerto/);
  });
});

describe('`max_cobrancas` é recusa, não corte', () => {
  it('acima do teto diz quantas casaram e como estreitar', async () => {
    const cliente = clienteDeTarefas(Array.from({ length: 30 }, (_, i) => crua({ id: `t${i}` })));
    const texto = await frase(() => cobranca(contexto(cliente, banco.db), { selo: 'teste' }));
    expect(texto).toContain(`30 tarefas casaram`);
    expect(texto).toContain(`o teto desta rodada é ${MAX_COBRANCAS_PADRAO}`);
    expect(texto).toMatch(/max_cobrancas: 30/);
    expect(texto).toMatch(/não corte nas primeiras/);
  });

  it('com o teto explícito, passa', async () => {
    const cliente = clienteDeTarefas(Array.from({ length: 30 }, (_, i) => crua({ id: `t${i}` })));
    const r = await cobranca(contexto(cliente, banco.db), { selo: 'teste', max_cobrancas: 30 });
    expect(r.total_de_candidatas).toBe(30);
  });
});

describe('a prévia e o contrato de escrita', () => {
  it('a prévia NÃO escreve: nenhum POST sai, e o custo vem antes', async () => {
    const cliente = clienteDeTarefas([crua({ id: 'a' })]);
    const r = await cobranca(contexto(cliente, banco.db), { selo: 'teste' });

    expect(cliente.caminhos.some((c) => c.includes('/comment'))).toBe(false);
    expect(r.aplicou).toBe(false);
    expect(r.cobradas).toBe(0);
    expect(r.custo.requisicoes).toBe(1);
    expect(comoTexto(r)).toMatch(/PRÉVIA — nada foi escrito/);
    expect(banco.db.prepare('SELECT count(*) AS n FROM cobrancas').get()).toMatchObject({ n: 0 });
  });

  it('o texto traz, por tarefa, selo, lista, dias vencida e quem vai ser mencionado', async () => {
    const cliente = clienteDeTarefas([crua({ id: 'a' })]);
    const texto = comoTexto(await cobranca(contexto(cliente, banco.db), { selo: 'teste' }));
    expect(texto).toContain('teste');
    expect(texto).toContain('lista Produção');
    expect(texto).toContain('@Lucas Ferreira');
    expect(texto).toMatch(/há 21 dia\(s\)/);
    // Com o padrão 0, a frase do limite estrito fala do HOJE — que é o que
    // alguém olhando a lista pergunta primeiro.
    expect(texto).toMatch(/O corte é ESTRITO e em dia local: o que vence HOJE não entra/);
    expect(texto).toMatch(/todas as vencidas/);
  });

  it('a frase que impede o modelo de cobrar sozinho está no texto da prévia', async () => {
    const cliente = clienteDeTarefas([crua({ id: 'a' })]);
    const texto = comoTexto(await cobranca(contexto(cliente, banco.db), { selo: 'teste' }));
    expect(texto).toContain('NÃO repita esta chamada por conta própria');
    expect(texto).toContain('NÃO chame `cobrar` sozinho');
    expect(texto).toMatch(/não existe `descobrar`/);
  });

  it('`confirmar: true` sem `plan_hash` recusa falando de revisão, não de hash errado', async () => {
    const cliente = clienteDeTarefas([crua({ id: 'a' })]);
    const texto = await frase(() =>
      cobranca(contexto(cliente, banco.db), { selo: 'teste', confirmar: true }),
    );
    expect(texto).toMatch(/exige o `plan_hash`/);
    expect(texto).toMatch(/Rode `planejar_cobranca`/);
  });

  it('hash velho recusa; o hash da prévia escreve', async () => {
    const cliente = clienteDeTarefas([crua({ id: 'a' })]);
    const c = contexto(cliente, banco.db);
    const previa = await cobranca(c, { selo: 'teste' });

    const texto = await frase(() =>
      cobranca(c, { selo: 'teste', confirmar: true, plan_hash: 'f'.repeat(64) }),
    );
    expect(texto).toMatch(/não corresponde à lista de agora/);

    const feito = await cobranca(c, { selo: 'teste', confirmar: true, plan_hash: previa.plan_hash });
    expect(feito.aplicou).toBe(true);
    expect(feito.cobradas).toBe(1);
  });
});

describe('cobrar de verdade (com cliente falso)', () => {
  it('posta um comentário por tarefa, grava em `cobrancas` e a segunda rodada cobra ZERO', async () => {
    const cliente = clienteDeTarefas([crua({ id: 'a' }), crua({ id: 'b' })]);
    const c = contexto(cliente, banco.db);
    const previa = await cobranca(c, { selo: 'teste' });
    const feito = await cobranca(c, { selo: 'teste', confirmar: true, plan_hash: previa.plan_hash });

    expect(feito.cobradas).toBe(2);
    expect(cliente.caminhos.filter((x) => x.includes('/comment'))).toEqual([
      '/task/a/comment',
      '/task/b/comment',
    ]);
    // O corpo é a variante `tag`, e não tem `comment_text` nem `assignee`.
    const corpo = cliente.corpos.find((x) => (x as Record<string, unknown>)['comment'] !== undefined);
    expect(Object.keys(corpo as object)).not.toContain('comment_text');
    expect(Object.keys(corpo as object)).not.toContain('assignee');
    expect((corpo as { comment: unknown[] }).comment[0]).toEqual({
      text: '@Lucas Ferreira',
      type: 'tag',
    });

    const linhas = banco.db
      .prepare('SELECT task_id, estado, comment_id FROM cobrancas ORDER BY task_id')
      .all();
    expect(linhas).toMatchObject([
      { task_id: 'a', estado: 'ok', comment_id: 'novo-comentario' },
      { task_id: 'b', estado: 'ok', comment_id: 'novo-comentario' },
    ]);

    // E a segunda rodada: as duas já foram cobradas, para sempre.
    const depois = await cobranca(c, { selo: 'teste' });
    expect(depois.total_de_candidatas).toBe(0);
    expect(depois.puladas).toHaveLength(2);
  });

  it('sem conferência, o texto diz "notificação NÃO conferida" — nunca "cobrado" sem base', async () => {
    const cliente = clienteDeTarefas([crua({ id: 'a' })]);
    const c = contexto(cliente, banco.db);
    const previa = await cobranca(c, { selo: 'teste' });
    const feito = await cobranca(c, { selo: 'teste', confirmar: true, plan_hash: previa.plan_hash });

    expect(feito.mencao_conferida).toBe(false);
    const texto = comoTexto(feito);
    expect(texto).toMatch(/notificação NÃO conferida/);
    expect(texto).toMatch(/conferir_no_clickup: true/);
    // E o registro guarda NULL: "não conferido" não é "não resolveu".
    expect(banco.db.prepare('SELECT mencao_resolvida FROM cobrancas').get()).toMatchObject({
      mencao_resolvida: null,
    });
  });

  it('com `conferir_no_clickup`, a menção que virou texto aparece como não resolvida', async () => {
    const cliente = clienteFalso((caminho, metodo) => {
      if (caminho === '/team') return { teams: [{ id: '9013' }] };
      if (caminho.includes('/comment')) {
        if (metodo === 'POST') return { id: 'c1' };
        // A menção que virou TEXTO: bloco sem `type` e sem `attributes`. É o
        // modo de falha silenciosa que a coluna `mencao_resolvida` existe para
        // deixar visível.
        return { comments: [{ id: 'c1', comment: [{ text: '@Lucas Ferreira' }] }] };
      }
      return { tasks: [crua({ id: 'a' })], last_page: true };
    });
    const c = contexto(cliente, banco.db);
    const previa = await cobranca(c, { selo: 'teste', conferir_no_clickup: true });
    const feito = await cobranca(c, {
      selo: 'teste',
      conferir_no_clickup: true,
      confirmar: true,
      plan_hash: previa.plan_hash,
    });

    expect(feito.candidatas[0]?.mencao_resolvida).toBe(false);
    expect(comoTexto(feito)).toMatch(/viraram TEXTO/);
    expect(banco.db.prepare('SELECT mencao_resolvida FROM cobrancas').get()).toMatchObject({
      mencao_resolvida: 0,
    });
  });
});

describe('o que foi publicado fica registrado, mesmo quando a conferência falha', () => {
  it('`GET` de conferência que falha NÃO perde o registro do comentário publicado', async () => {
    // O comentário já saiu quando a conferência roda. Exceção subindo daqui
    // fazia a borda não gravar `cobrancas` — e tarefa comentada sem linha no
    // registro volta para a fila e é cobrada OUTRA vez, que é o dano que o teto
    // de uma por tarefa existe para impedir.
    let posts = 0;
    const cliente = clienteFalso((caminho, metodo) => {
      if (caminho === '/team' || caminho.startsWith('/team?')) return { teams: [{ id: '9013' }] };
      if (caminho.includes('/comment')) {
        if (metodo === 'POST') {
          posts += 1;
          return { id: 'c1' };
        }
        throw new ErroDoClickUp('o ClickUp respondeu 500 em GET /comment.', undefined, { status: 500 });
      }
      return { tasks: [crua({ id: 'a' })], last_page: true };
    });
    const c = contexto(cliente, banco.db);
    const previa = await cobranca(c, { selo: 'teste', conferir_no_clickup: true });
    const feito = await cobranca(c, {
      selo: 'teste',
      conferir_no_clickup: true,
      confirmar: true,
      plan_hash: previa.plan_hash,
    });

    // A rodada não se perde, e o estado é `ok`: o POST deu certo.
    expect(feito.cobradas).toBe(1);
    expect(feito.candidatas[0]?.estado).toBe('ok');
    // "Não conferido" — que é diferente de "não resolveu".
    expect(feito.candidatas[0]?.mencao_resolvida).toBeUndefined();
    expect(banco.db.prepare('SELECT task_id, mencao_resolvida FROM cobrancas').get()).toMatchObject({
      task_id: 'a',
      mencao_resolvida: null,
    });

    // E a segunda rodada não cobra de novo: o teto valeu porque a linha existe.
    const depois = await cobranca(c, { selo: 'teste' });
    expect(depois.total_de_candidatas).toBe(0);
    expect(posts).toBe(1);
  });

  it('a ressalva do registro LOCAL aparece mesmo com `conferir_no_clickup: true`', async () => {
    // Ela estava gateada em `!mencao_conferida`, então a única chamada que se
    // anunciava olhando fora do registro local era justamente a que parava de
    // avisar que não olhou — e `conferir_no_clickup` confere a MENÇÃO depois de
    // comentar, nunca cobrança feita por outra pessoa.
    const r = await cobranca(contexto(clienteDeTarefas([crua({ id: 'a' })]), banco.db), {
      selo: 'teste',
      conferir_no_clickup: true,
    });
    expect(r.mencao_conferida).toBe(true);
    expect(comoTexto(r)).toMatch(/O registro de cobrança é LOCAL/);
  });

  it('a tarefa cujo responsável não tem `username` é PULADA, não cobrada por id', async () => {
    const cliente = clienteDeTarefas([
      { ...crua({ id: 'anonima' }), assignees: [{ id: 101 } as never] },
      crua({ id: 'com-nome' }),
    ]);
    const r = await cobranca(contexto(cliente, banco.db), { selo: 'teste' });

    expect(r.candidatas.map((x) => x.task_id)).toEqual(['com-nome']);
    expect(r.puladas[0]).toMatchObject({ task_id: 'anonima' });
    expect(r.puladas[0]?.motivo).toMatch(/username/);
  });
});

describe('o POST da cobrança não repete (§8.8)', () => {
  it('5xx fica `incerto` e é tentado UMA vez', async () => {
    const { buscador, chamadas } = buscadorDeRoteiro([() => resposta({ err: 'boom' }, 500)]);
    const cliente = criarCliente({ token: 'x', buscador, relogio: relogioFalso() });
    const r = await postarComentario({
      cliente,
      taskId: 'a',
      pessoas: [{ id: 101, nome: 'Lucas Ferreira', username: 'Lucas Ferreira' }],
    });

    expect(chamadas()).toBe(1);
    expect(r.estado).toBe('incerto');
    expect(r.http).toBe(500);
    expect(r.commentId).toBeUndefined();
  });

  it('o `http` gravado é o STATUS observado, não um 200 fixo', async () => {
    // `cobrancas.http` é coluna de procedência append-only: um `201` gravado
    // como `200` é incorrigível depois.
    const { buscador } = buscadorDeRoteiro([() => resposta({ id: 'c1' }, 201)]);
    const cliente = criarCliente({ token: 'x', buscador, relogio: relogioFalso() });
    const r = await postarComentario({
      cliente,
      taskId: 'a',
      pessoas: [{ id: 101, nome: 'Lucas Ferreira', username: 'Lucas Ferreira' }],
    });
    expect(r.estado).toBe('ok');
    expect(r.http).toBe(201);
  });

  it('4xx é `erro`: não postou nada, e a tarefa continua nunca cobrada', async () => {
    const { buscador } = buscadorDeRoteiro([() => resposta({ err: 'não achou' }, 404)]);
    const cliente = criarCliente({ token: 'x', buscador, relogio: relogioFalso() });
    const r = await postarComentario({
      cliente,
      taskId: 'a',
      pessoas: [{ id: 101, nome: 'Lucas Ferreira', username: 'Lucas Ferreira' }],
    });
    expect(r.estado).toBe('erro');
    expect(r.http).toBe(404);
  });
});
