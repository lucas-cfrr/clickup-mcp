import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  acompanhar,
  esperarExecucao,
  esquecerEmAndamento,
  ESPERA_MAXIMA_S,
  ESPERA_PADRAO_S,
  estaRodandoAqui,
  segundosDeEspera,
} from '../src/core/execucoes-ativas.ts';
import { planHash } from '../src/core/plano/hash.ts';
import { montarPlano } from '../src/core/plano/montar.ts';
import {
  aplicar,
  type Contexto,
  statusExecucao,
  textoDeAplicar,
  textoDeStatus,
} from '../src/mcp/tools/aplicar.ts';
import { ambienteDeTeste, bancoDeTeste } from './ajuda.ts';
import { clienteFalso, type ClienteFalso } from './ajuda-clickup.ts';

/** O ambiente da suíte: a raiz deste repo, resolvida uma vez (▲1). */
const AMB = ambienteDeTeste();

const FP = 'pk_…abc123def456';
const DESTINO = 'space:90177957205';
const START = '2026-11-01';

/** Nunca resolve: deixa a promessa do trabalho ganhar a corrida. */
const nuncaDorme = () => new Promise<void>(() => {});
/** Resolve na hora: deixa o prazo ganhar. */
const dormeJa = async () => {};

describe('a espera (3b.9): o conserto dos treze `sleep`', () => {
  let db: DatabaseSync;
  let fechar: () => void;

  beforeEach(() => {
    // O mapa de execuções em voo é de módulo: sem limpar, um trabalho que nunca
    // resolve num teste faz o seguinte achar que a execução é deste processo.
    esquecerEmAndamento();
    const t = bancoDeTeste();
    db = t.db;
    fechar = t.fechar;
    db.prepare(
      `INSERT INTO execucoes (id, template, template_sha, selo, vars, plan_hash, destino, dry_run,
        token_fp, status, requisicoes, criada_em)
       VALUES (1, 'sprint', 'a', 's', '{}', 'h', ?, 0, ?, 'aplicando', 0, '2026-11-01T12:00:00.000Z')`,
    ).run(DESTINO, FP);
  });

  afterEach(() => fechar());

  it('acorda na promessa do segundo plano: o prazo é TETO, não latência', async () => {
    let terminar = () => {};
    const trabalho = new Promise<void>((r) => {
      terminar = r;
    });
    acompanhar(1, trabalho);
    expect(estaRodandoAqui(1)).toBe(true);

    // O prazo nunca chega (nuncaDorme), então quem decide é o trabalho.
    const espera = esperarExecucao({ db, execucaoId: 1, segundos: 25, dormir: nuncaDorme });
    terminar();
    expect(await espera).toBe('terminou');
  });

  it('estourar o prazo não é falha: devolve `prazo` e a execução segue', async () => {
    acompanhar(1, new Promise<void>(() => {}));
    expect(await esperarExecucao({ db, execucaoId: 1, segundos: 25, dormir: dormeJa })).toBe('prazo');
    // E a execução continua `aplicando`: a espera não a tocou.
    expect((db.prepare('SELECT status FROM execucoes WHERE id = 1').get() as { status: string }).status).toBe(
      'aplicando',
    );
  });

  it('cancelar a conversa aborta a espera — ela não fica pendurada', async () => {
    acompanhar(1, new Promise<void>(() => {}));
    const controle = new AbortController();
    const espera = esperarExecucao({
      db,
      execucaoId: 1,
      segundos: 25,
      signal: controle.signal,
      dormir: nuncaDorme,
    });
    controle.abort();
    expect(await espera).toBe('cancelado');
  });

  it('sinal já abortado não entra na espera', async () => {
    const controle = new AbortController();
    controle.abort();
    expect(await esperarExecucao({ db, execucaoId: 1, segundos: 25, signal: controle.signal })).toBe(
      'cancelado',
    );
  });

  it('execução de OUTRO processo não tem promessa: a espera consulta o registro', async () => {
    // A trava é entre processos (§8.6), então esperar por execução que outra
    // janela do host começou é caminho legítimo — e lá não há promessa.
    expect(estaRodandoAqui(1)).toBe(false);

    let voltas = 0;
    const dormir = async () => {
      voltas += 1;
      if (voltas === 3) db.prepare("UPDATE execucoes SET status = 'concluida' WHERE id = 1").run();
    };

    expect(await esperarExecucao({ db, execucaoId: 1, segundos: 25, dormir })).toBe('terminou');
    expect(voltas).toBe(3);
  });

  it('execução já terminada volta na hora, sem esperar nada', async () => {
    db.prepare("UPDATE execucoes SET status = 'concluida' WHERE id = 1").run();
    expect(await esperarExecucao({ db, execucaoId: 1, segundos: 25, dormir: dormeJa })).toBe(
      'nao-estava-rodando',
    );
  });

  it('o prazo é limitado, e 0 desliga a espera', () => {
    expect(segundosDeEspera(undefined)).toBe(ESPERA_PADRAO_S);
    expect(segundosDeEspera(0)).toBe(0);
    expect(segundosDeEspera(-5)).toBe(0);
    expect(segundosDeEspera(10)).toBe(10);
    // Acima do máximo, o risco passa a ser o host cortar a chamada (o default do
    // SDK é 60 s), então o pedido é aparado em silêncio.
    expect(segundosDeEspera(600)).toBe(ESPERA_MAXIMA_S);
    expect(ESPERA_MAXIMA_S).toBeLessThan(60);
  });
});

describe('a espera nas ferramentas (3b.9)', () => {
  let db: DatabaseSync;
  let fechar: () => void;
  let trabalhos: Promise<unknown>[];

  beforeEach(() => {
    esquecerEmAndamento();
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

  const clienteOk = () =>
    clienteFalso((caminho, metodo) => {
      if (caminho.endsWith('/field') && metodo === 'GET') return { fields: [] };
      if (caminho.endsWith('/checklist')) return { checklist: { id: 'cl1' } };
      return { id: 'x1' };
    });

  const argsDoSprint = () => ({
    template: 'sprint',
    vars: { numero: '12' },
    start: START,
    destino: DESTINO,
    plan_hash: planHash(
      montarPlano({ ambiente: AMB, template: 'sprint', vars: { numero: '12' }, start: START }).plano,
      FP,
    ),
    confirmar: true,
  });

  it('o `aplicar` de um template pequeno TERMINA dentro da própria chamada', async () => {
    const comecou = Date.now();
    const s = await aplicar(contexto(clienteOk()), argsDoSprint());

    expect(s.iniciada).toBe(true);
    expect(s.terminou).toBe(true);
    expect(s.esperou_segundos).toBe(ESPERA_PADRAO_S);
    // E voltou na hora: o prazo de 20 s é teto, não latência.
    expect(Date.now() - comecou).toBeLessThan(2000);
    expect(textoDeAplicar(s)).toContain('TERMINOU, dentro desta chamada');
  });

  it('`aguardar_segundos: 0` devolve na hora, sem esperar — é o modo "olhar"', async () => {
    const s = await aplicar(contexto(clienteOk()), { ...argsDoSprint(), aguardar_segundos: 0 });
    expect(s.terminou).toBe(false);
    expect(s.esperou_segundos).toBe(0);
    await Promise.all(trabalhos);
  });

  it('quando NÃO terminou, o texto diz exatamente como esperar — e que não é `sleep`', async () => {
    const s = await aplicar(contexto(clienteOk()), { ...argsDoSprint(), aguardar_segundos: 0 });
    const texto = textoDeAplicar(s);

    // É a lição dos treze `sleep`: sem dizer COMO esperar, quem chama inventa.
    expect(texto).toContain('aguardar_segundos');
    expect(texto).toContain('não** use `sleep`');
    await Promise.all(trabalhos);
  });

  it('`status_execucao` com espera volta no fim da execução', async () => {
    const cliente = clienteOk();
    const c = contexto(cliente);
    await aplicar(c, { ...argsDoSprint(), aguardar_segundos: 0 });

    const s = await statusExecucao(c, 1, 25);
    expect(s.esperou_segundos).toBe(25);
    expect(s.status).toBe('concluida');
    expect(s.requisicoes).toBe(8);
    await Promise.all(trabalhos);
  });

  it('`status_execucao` sem espera só olha, e o texto ensina a esperar', async () => {
    const c = contexto(clienteOk());
    db.prepare(
      `INSERT INTO execucoes (id, template, template_sha, selo, vars, plan_hash, destino, dry_run,
        token_fp, status, requisicoes, criada_em)
       VALUES (7, 'sprint', 'a', 's', '{"numero":{"valor":"12","origem":"argumento"}}', 'h', ?, 0, ?,
               'aplicando', 3, '2026-11-01T12:00:00.000Z')`,
    ).run(DESTINO, FP);

    const s = await statusExecucao(c, 7, 0);
    expect(s.status).toBe('aplicando');
    expect(s.esperou_segundos).toBeUndefined();
    expect(textoDeStatus(s)).toContain('aguardar_segundos');
    expect(textoDeStatus(s)).toContain('Não use `sleep`');
  });
});
