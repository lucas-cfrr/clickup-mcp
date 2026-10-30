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
import { criarCliente } from '../src/core/clickup/client.ts';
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
    // Vencida em 01/10, há 45 dias: atrasada em qualquer corte destes testes.
    due_date: String(dia(2026, 9, 1)),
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

  it('`corte: 60` afirma a janela de 60 dias, e não a de 30', async () => {
    const antiga = crua({ id: 'antiga', due_date: String(dia(2026, 8, 20)) });
    const cliente = clienteDeTarefas([antiga]);
    const r = await cobranca(contexto(cliente, banco.db), { selo: 'teste', corte: 60 });
    expect(r.janela_dias).toBe(60);
    expect(r.corte_dias).toBe(60);
    // Vencida há 56 dias: dentro da janela de 60, fora do corte de 60.
    expect(r.candidatas).toEqual([]);
  });

  it('`corte` acima de 90 é recusa, e a frase manda para a dash de status', async () => {
    const texto = await frase(() =>
      cobranca(contexto(clienteDeTarefas([]), banco.db), { selo: 'teste', corte: 120 }),
    );
    expect(texto).toMatch(/passa do teto de 90/);
    expect(texto).toMatch(/acervo histórico/);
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
    expect(texto).toMatch(/há 45 dia\(s\)/);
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

describe('o POST da cobrança não repete (§8.8)', () => {
  it('5xx fica `incerto` e é tentado UMA vez', async () => {
    const { buscador, chamadas } = buscadorDeRoteiro([() => resposta({ err: 'boom' }, 500)]);
    const cliente = criarCliente({ token: 'x', buscador, relogio: relogioFalso() });
    const r = await postarComentario({
      cliente,
      taskId: 'a',
      pessoas: [{ id: 101, nome: 'Lucas Ferreira' }],
    });

    expect(chamadas()).toBe(1);
    expect(r.estado).toBe('incerto');
    expect(r.http).toBe(500);
    expect(r.commentId).toBeUndefined();
  });

  it('4xx é `erro`: não postou nada, e a tarefa continua nunca cobrada', async () => {
    const { buscador } = buscadorDeRoteiro([() => resposta({ err: 'não achou' }, 404)]);
    const cliente = criarCliente({ token: 'x', buscador, relogio: relogioFalso() });
    const r = await postarComentario({
      cliente,
      taskId: 'a',
      pessoas: [{ id: 101, nome: 'Lucas Ferreira' }],
    });
    expect(r.estado).toBe('erro');
    expect(r.http).toBe(404);
  });
});
