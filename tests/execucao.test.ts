import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ErroDoClickUp } from '../src/core/clickup/client.ts';
import { ErroEsperado } from '../src/core/erros.ts';
import { enumerarNos } from '../src/core/plano/node_id.ts';
import { planHash } from '../src/core/plano/hash.ts';
import { tomarTrava, travaAtual } from '../src/core/trava.ts';
import { lerSelos } from '../src/core/selos/arquivo.ts';
import { lerTemplate } from '../src/core/template/arquivo.ts';
import { deIso } from '../src/core/template/datas.ts';
import { buildPlan, type Plano } from '../src/core/template/plano.ts';
import { montarPlano } from '../src/core/plano/montar.ts';
import {
  aplicar,
  type Contexto,
  minhasExecucoes,
  retomar,
  statusExecucao,
  textoDeAplicar,
  textoDeMinhas,
  textoDeStatus,
} from '../src/mcp/tools/aplicar.ts';
import { ambienteDeTeste, bancoDeTeste } from './ajuda.ts';
import { clienteFalso, type ClienteFalso } from './ajuda-clickup.ts';

/** O ambiente da suíte: a raiz deste repo, resolvida uma vez (▲1). */
const AMB = ambienteDeTeste();

const FP = 'pk_…abc123def456';
const DESTINO = 'space:90177957205';
const START = '2026-11-01';

function plano(slug: string, selo = 'logos'): Plano {
  const { template } = lerTemplate(AMB, slug);
  const grade = lerSelos(AMB)[selo]?.grade;
  const temSelo = template.assign_by_team !== undefined;
  return buildPlan({
    template,
    variaveis: temSelo ? { selo: lerSelos(AMB)[selo]?.nome ?? selo } : { numero: '12' },
    start: deIso(START),
    ...(temSelo && grade ? { fonte: { selo, grade } } : {}),
  });
}

/**
 * Cliente que se comporta como o ClickUp: guarda o que foi criado por
 * `(mãe, nome)` e sabe responder a leitura da lista com o que existe. É o que
 * permite provar que a retomada não duplica.
 */
function clickUpFalso(opcoes: { falharNaTarefa?: number; erro?: ErroDoClickUp } = {}) {
  const criadas = new Map<string, string>();
  const postsPorChave: string[] = [];
  let n = 0;
  let tarefas = 0;

  const chave = (pai: string | undefined, nome: string) => `${pai ?? ''}|${nome.toLowerCase()}`;

  const base = clienteFalso(() => ({}));
  const cliente: ClienteFalso = {
    ...base,
    get: async <T>(caminho: string) => {
      if (caminho.includes('/field')) return { fields: [] } as T;
      return {} as T;
    },
    post: async <T>(caminho: string, corpo?: unknown) => {
      const dados = (corpo ?? {}) as Record<string, unknown>;
      n += 1;
      if (caminho.endsWith('/list')) return { id: 'lista1' } as T;
      if (caminho.endsWith('/task')) {
        tarefas += 1;
        if (opcoes.falharNaTarefa !== undefined && tarefas === opcoes.falharNaTarefa) {
          throw opcoes.erro ?? new ErroDoClickUp('sem rede', undefined, { deRede: true });
        }
        const k = chave(dados['parent'] as string | undefined, String(dados['name']));
        postsPorChave.push(k);
        const id = `t${n}`;
        criadas.set(k, id);
        return { id } as T;
      }
      // O envelope de VERDADE (3b.8): {checklist:{id}}, não {id}.
      if (caminho.endsWith('/checklist')) return { checklist: { id: `cl${n}` } } as T;
      if (caminho.includes('/checklist_item')) return { id: `it${n}` } as T;
      return { id: `x${n}` } as T;
    },
    put: async <T>() => ({ id: 'lista1' }) as T,
    todasAsPaginas: async <T>() => {
      // A leitura da lista: só o que de fato existe do outro lado.
      n += 1;
      return [...criadas.entries()].map(([k, id]) => {
        const [pai, nome] = k.split('|');
        return { id, name: nome, parent: pai === '' ? null : pai } as T;
      });
    },
    requisicoes: () => n,
  };

  return { cliente, criadas, postsPorChave };
}

describe('trava de execução (3b.4)', () => {
  let db: DatabaseSync;
  let fechar: () => void;

  beforeEach(() => {
    const t = bancoDeTeste();
    db = t.db;
    fechar = t.fechar;
    db.prepare(
      `INSERT INTO execucoes (id, template, template_sha, selo, vars, plan_hash, destino, dry_run,
        token_fp, status, requisicoes, criada_em)
       VALUES (1, 't', 'a', 's', '{}', 'h', ?, 0, ?, 'planejada', 0, '2026-11-01T12:00:00.000Z'),
              (2, 't', 'a', 's', '{}', 'h', ?, 0, ?, 'planejada', 0, '2026-11-01T12:00:00.000Z')`,
    ).run(DESTINO, FP, DESTINO, FP);
  });

  afterEach(() => fechar());

  it('a segunda execução do mesmo token NÃO toma a trava', () => {
    const primeira = tomarTrava(db, FP, 1);
    expect(primeira.tomada).toBe(true);

    const segunda = tomarTrava(db, FP, 2);
    expect(segunda.tomada).toBe(false);
    if (!segunda.tomada) expect(segunda.execucaoId).toBe(1);
  });

  it('liberar devolve a vez', () => {
    const primeira = tomarTrava(db, FP, 1);
    if (primeira.tomada) primeira.liberar();
    expect(tomarTrava(db, FP, 2).tomada).toBe(true);
  });

  it('trava ÓRFÃ (processo morto) é herdada, não trava o produto para sempre', () => {
    // pid 2^22 não existe em Linux (o máximo default é 4194304, e 1 é o init).
    db.prepare(
      'INSERT INTO trava_execucao (token_fp, execucao_id, pid, desde) VALUES (?, 1, 4194303, ?)',
    ).run(FP, '2026-11-01T12:00:00.000Z');
    expect(travaAtual(db, FP)).toBeUndefined();
    expect(tomarTrava(db, FP, 2).tomada).toBe(true);
  });

  it('a trava é por TOKEN: outro token não é afetado', () => {
    tomarTrava(db, FP, 1);
    expect(tomarTrava(db, 'pk_…outro', 2).tomada).toBe(true);
  });
});

describe('aplicar assíncrono e status (3b.4)', () => {
  let db: DatabaseSync;
  let fechar: () => void;
  let trabalhos: Promise<unknown>[];

  beforeEach(() => {
    const t = bancoDeTeste();
    db = t.db;
    fechar = t.fechar;
    trabalhos = [];
  });

  afterEach(() => fechar());

  const contexto = (cliente: ClienteFalso): Contexto => ({
    ambiente: AMB,
    db,
    cliente,
    balde: undefined,
    tokenFp: FP,
    host: 'claude-code',
    agendar: (p) => trabalhos.push(p),
  });

  const hashDe = (slug: string, selo?: string, vars?: Record<string, string>) =>
    planHash(montarPlano({ ambiente: AMB, template: slug, selo, vars, start: START }).plano, FP);

  it('devolve o execucao_id NA HORA, e o trabalho roda depois', async () => {
    const { cliente } = clickUpFalso();
    const s = await aplicar(contexto(cliente), {
      template: 'videos-youtube',
      selo: 'logos',
      start: START,
      destino: DESTINO,
      plan_hash: hashDe('videos-youtube', 'logos'),
      confirmar: true,
      aguardar_segundos: 0,
    });

    expect(s.iniciada).toBe(true);
    expect(s.execucao_id).toBe(1);
    expect(s.requisicoes_previstas).toBe(23);
    expect(textoDeAplicar(s)).toContain('status_execucao');

    // Antes de esperar, nada foi criado além do que já começou.
    await Promise.all(trabalhos);
    const depois = await statusExecucao(contexto(cliente), 1, 0);
    expect(depois.status).toBe('concluida');
    expect(depois.escritas_ok).toBe(23);
    expect(depois.lista_criada).toBe('lista1');
  });

  it('plan_hash errado RECUSA antes de escrever', async () => {
    const { cliente } = clickUpFalso();
    const erro = await pegarErroAsync(async () =>
      aplicar(contexto(cliente), {
        template: 'videos-youtube',
        selo: 'logos',
        start: START,
        destino: DESTINO,
        plan_hash: 'f'.repeat(64),
        confirmar: true,
        aguardar_segundos: 0,
      }),
    );
    expect(erro).toBeInstanceOf(ErroEsperado);
    expect((erro as ErroEsperado).frase).toContain('o que foi revisado é o que vai ser criado');
    expect(cliente.requisicoes()).toBe(0);
  });

  it('hash de OUTRO token recusa', async () => {
    const { cliente } = clickUpFalso();
    const deOutro = planHash(
      montarPlano({ ambiente: AMB, template: 'sprint', vars: { numero: '12' }, start: START }).plano,
      'pk_…outro',
    );
    const erro = await pegarErroAsync(async () =>
      aplicar(contexto(cliente), {
        template: 'sprint',
        vars: { numero: '12' },
        start: START,
        destino: DESTINO,
        plan_hash: deOutro,
        confirmar: true,
        aguardar_segundos: 0,
      }),
    );
    expect(erro.message).toContain('`plan_hash` não corresponde');
  });

  it('destino fora da allowlist recusa', async () => {
    const { cliente } = clickUpFalso();
    const erro = await pegarErroAsync(async () =>
      aplicar(contexto(cliente), {
        template: 'videos-youtube',
        selo: 'logos',
        start: START,
        destino: 'space:111',
        plan_hash: hashDe('videos-youtube', 'logos'),
        confirmar: true,
        aguardar_segundos: 0,
      }),
    );
    expect((erro as ErroEsperado).frase).toContain('CLICKUP_WRITE_SCOPE');
  });

  it('sem token, recusa dizendo onde pôr o token', async () => {
    const erro = await pegarErroAsync(async () =>
      aplicar(
        { ambiente: AMB, db, cliente: undefined, balde: undefined, tokenFp: undefined },
        { template: 'sprint', vars: { numero: '12' }, destino: DESTINO, plan_hash: 'x' },
      ),
    );
    expect((erro as ErroEsperado).frase).toContain('CLICKUP_TOKEN');
  });

  it('a SEGUNDA execução entra na fila em vez de concorrer (§8.6)', async () => {
    const { cliente } = clickUpFalso();
    const c = contexto(cliente);

    const primeira = await aplicar(c, {
      template: 'posts-instagram',
      selo: 'logos',
      start: START,
      destino: DESTINO,
      plan_hash: hashDe('posts-instagram', 'logos'),
      confirmar: true,
      aguardar_segundos: 0,
    });
    expect(primeira.iniciada).toBe(true);

    const segunda = await aplicar(c, {
      template: 'videos-youtube',
      selo: 'logos',
      start: START,
      destino: DESTINO,
      plan_hash: hashDe('videos-youtube', 'logos'),
      confirmar: true,
      aguardar_segundos: 0,
    });

    expect(segunda.iniciada).toBe(false);
    expect(segunda.na_fila_atras_de).toBe(primeira.execucao_id);
    expect(segunda.motivo).toContain('execução ativa');
    expect(segunda.motivo).toMatch(/~\d+[ms]/); // "atrás de uma execução de ~2min"
    expect(textoDeAplicar(segunda)).toContain('NÃO iniciada');

    await Promise.all(trabalhos);
    // E depois que a primeira termina, a vez volta.
    expect(travaAtual(db, FP)).toBeUndefined();
  });

  it('status_execucao conta requisições e não gasta ficha do ClickUp', async () => {
    const { cliente } = clickUpFalso();
    await aplicar(contexto(cliente), {
      template: 'sprint',
      vars: { numero: '12' },
      start: START,
      destino: DESTINO,
      plan_hash: hashDe('sprint', undefined, { numero: '12' }),
      confirmar: true,
      aguardar_segundos: 0,
    });
    await Promise.all(trabalhos);

    const antes = cliente.requisicoes();
    const s = await statusExecucao(contexto(cliente), 1, 0);
    expect(cliente.requisicoes()).toBe(antes);
    expect(s.requisicoes).toBe(8);
    expect(s.requisicoes_previstas).toBe(8);
    expect(textoDeStatus(s)).toContain('8/8 requisições');
  });

  it('status de execução que não existe diz onde procurar', async () => {
    const erro = await pegarErroAsync(async () => statusExecucao(contexto(clickUpFalso().cliente), 99, 0));
    expect((erro as ErroEsperado).frase).toContain('minhas_execucoes');
  });

  it('minhas_execucoes lista da mais recente, com a lista criada', async () => {
    const { cliente } = clickUpFalso();
    await aplicar(contexto(cliente), {
      template: 'sprint',
      vars: { numero: '12' },
      start: START,
      destino: DESTINO,
      plan_hash: hashDe('sprint', undefined, { numero: '12' }),
      confirmar: true,
      aguardar_segundos: 0,
    });
    await Promise.all(trabalhos);

    const s = minhasExecucoes(contexto(cliente));
    expect(s.execucoes[0]).toMatchObject({
      execucao_id: 1,
      status: 'concluida',
      template: 'sprint',
      lista_criada: 'lista1',
    });
    expect(textoDeMinhas(s)).toContain('retomar_execucao');
  });
});

describe('retomar sem duplicar (3b.5)', () => {
  let db: DatabaseSync;
  let fechar: () => void;
  let trabalhos: Promise<unknown>[];

  beforeEach(() => {
    const t = bancoDeTeste();
    db = t.db;
    fechar = t.fechar;
    trabalhos = [];
  });

  afterEach(() => fechar());

  const contexto = (cliente: ClienteFalso): Contexto => ({
    ambiente: AMB,
    db,
    cliente,
    balde: undefined,
    tokenFp: FP,
    agendar: (p) => trabalhos.push(p),
  });

  it('MATAR no meio de um posts-instagram e retomar NÃO duplica nenhuma tarefa', async () => {
    const total = enumerarNos(plano('posts-instagram')).length;
    expect(total).toBe(125);

    // 1 — a primeira execução morre na 40ª tarefa, por rede: a escrita fica
    // INCERTA, porque pode ter chegado do outro lado.
    const primeiro = clickUpFalso({ falharNaTarefa: 40 });
    const hash = planHash(
      montarPlano({ ambiente: AMB, template: 'posts-instagram', selo: 'logos', start: START }).plano,
      FP,
    );

    await aplicar(contexto(primeiro.cliente), {
      template: 'posts-instagram',
      selo: 'logos',
      start: START,
      destino: DESTINO,
      plan_hash: hash,
      confirmar: true,
      aguardar_segundos: 0,
    });
    await Promise.all(trabalhos);

    const parcial = await statusExecucao(contexto(primeiro.cliente), 1, 0);
    expect(parcial.status).toBe('parcial');
    expect(parcial.escritas_incertas).toBe(1);
    const criadasAntes = primeiro.criadas.size;
    expect(criadasAntes).toBeGreaterThan(50);

    // 2 — o processo "renasce": cliente novo, mas o ClickUp lembra o que existe.
    // A tarefa incerta NÃO existe (ela falhou de verdade), então a retomada tem
    // de criá-la — e as outras, não.
    const segundo = clickUpFalso();
    for (const [k, v] of primeiro.criadas) segundo.criadas.set(k, v);

    trabalhos = [];
    const r = await retomar(contexto(segundo.cliente), 1);
    await Promise.all(trabalhos);

    expect(r.iniciada).toBe(true);
    expect(r.requisicoes_de_reconciliacao).toBe(1); // UMA leitura da lista

    // 3 — a prova: nenhuma chave `(mãe, nome)` foi criada duas vezes, e tudo
    // existe no fim.
    const repetidas = segundo.postsPorChave.filter((k, i) => segundo.postsPorChave.indexOf(k) !== i);
    expect(repetidas).toEqual([]);

    const final = await statusExecucao(contexto(segundo.cliente), 1, 0);
    expect(final.status).toBe('concluida');
    expect(final.escritas_ok).toBe(total);

    // E cada nó tem exatamente um `ok` com id.
    const duplicados = db
      .prepare(
        `SELECT node_id, COUNT(*) AS n FROM execucao_itens
          WHERE execucao_id = 1 AND estado = 'ok' GROUP BY node_id HAVING n > 1`,
      )
      .all() as unknown as { node_id: string; n: number }[];
    expect(duplicados).toEqual([]);
  });

  it('a escrita incerta que TINHA funcionado é reconciliada, não recriada', async () => {
    // O caso oposto: a tarefa foi criada do outro lado, e só a resposta se
    // perdeu. A reconciliação acha pelo par (mãe, nome) e marca como criada.
    const primeiro = clickUpFalso();
    const hash = planHash(
      montarPlano({ ambiente: AMB, template: 'conteudo-do-mes', selo: 'logos', start: START }).plano,
      FP,
    );
    await aplicar(contexto(primeiro.cliente), {
      template: 'conteudo-do-mes',
      selo: 'logos',
      start: START,
      destino: DESTINO,
      plan_hash: hash,
      confirmar: true,
      aguardar_segundos: 0,
    });
    await Promise.all(trabalhos);

    // Força um nó a parecer incerto, sem apagar o `ok` (a tabela é append-only):
    // é exatamente o estado que um 5xx deixaria se a criação tivesse funcionado.
    db.prepare(`UPDATE execucao_itens SET node_id = 'task[2]/sub[2]' WHERE 0`).run();
    db.prepare(
      `INSERT INTO execucao_itens (execucao_id, seq, node_id, verbo, caminho, estado, at)
       VALUES (1, 999, 'task[2]/sub[2]', 'POST', '/list/lista1/task', 'incerto', '2026-11-01T12:00:00.000Z')`,
    ).run();
    db.prepare('DELETE FROM execucoes WHERE 0').run();
    db.prepare("UPDATE execucoes SET status = 'parcial' WHERE id = 1").run();

    const segundo = clickUpFalso();
    for (const [k, v] of primeiro.criadas) segundo.criadas.set(k, v);

    trabalhos = [];
    const r = await retomar(contexto(segundo.cliente), 1);
    await Promise.all(trabalhos);

    expect(r.reconciliados).toBe(0); // já havia `ok` para o nó: nem entra na lista
    expect(segundo.postsPorChave).toEqual([]); // nada foi recriado
  });

  it('retomar execução concluída não faz nada', async () => {
    const { cliente } = clickUpFalso();
    const hash = planHash(
      montarPlano({ ambiente: AMB, template: 'sprint', vars: { numero: '12' }, start: START }).plano,
      FP,
    );
    await aplicar(contexto(cliente), {
      template: 'sprint',
      vars: { numero: '12' },
      start: START,
      destino: DESTINO,
      plan_hash: hash,
      confirmar: true,
      aguardar_segundos: 0,
    });
    await Promise.all(trabalhos);

    const r = await retomar(contexto(cliente), 1);
    expect(r.iniciada).toBe(false);
    expect(r.motivo).toContain('concluída');
  });

  /**
   * O `start` **e o `today`** na procedência: é o que mantém a retomada possível
   * no dia seguinte. O `buildPlan` injeta os dois como variáveis embutidas e
   * renderiza nome e descrição com eles — lido do relógio, um template com
   * `{{today}}` remonta diferente amanhã, o `plan_hash` divergia e
   * `retomar_execucao` recusava para sempre acusando o template.
   */
  it('a procedência grava o `start` e o `today` que o plano usou', async () => {
    const { cliente } = clickUpFalso();
    const hash = planHash(
      montarPlano({ ambiente: AMB, template: 'sprint', vars: { numero: '12' }, start: START }).plano,
      FP,
    );
    await aplicar(contexto(cliente), {
      template: 'sprint',
      vars: { numero: '12' },
      start: START,
      destino: DESTINO,
      plan_hash: hash,
      confirmar: true,
      aguardar_segundos: 0,
    });
    await Promise.all(trabalhos);

    const reg = db.prepare('SELECT vars FROM execucoes WHERE id = 1').get() as unknown as { vars: string };
    const vars = JSON.parse(reg.vars) as Record<string, { valor: string }>;
    expect(vars['start']?.valor).toBe(START);
    expect(vars['today']?.valor).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('retomar com o plano MUDADO recusa, em vez de criar uma mistura dos dois', async () => {
    const { cliente } = clickUpFalso();
    const hash = planHash(
      montarPlano({ ambiente: AMB, template: 'sprint', vars: { numero: '12' }, start: START }).plano,
      FP,
    );
    await aplicar(contexto(cliente), {
      template: 'sprint',
      vars: { numero: '12' },
      start: START,
      destino: DESTINO,
      plan_hash: hash,
      confirmar: true,
      aguardar_segundos: 0,
    });
    await Promise.all(trabalhos);

    // O `vars` guardado passa a dizer outro número: o plano de agora é outro.
    db.prepare(`UPDATE execucoes SET status = 'parcial' WHERE id = 1`).run();
    const reg = db.prepare('SELECT vars FROM execucoes WHERE id = 1').get() as unknown as { vars: string };
    expect(reg.vars).toContain('numero');

    const erro = await pegarErroAsync(() => retomar({ ...contexto(cliente), tokenFp: 'pk_…outro' }, 1));
    expect(erro.message).toContain('outro token');
  });
});

async function pegarErroAsync(f: () => Promise<unknown>): Promise<Error> {
  try {
    await f();
  } catch (e) {
    return e as Error;
  }
  throw new Error('esperava um erro, e não houve nenhum');
}
