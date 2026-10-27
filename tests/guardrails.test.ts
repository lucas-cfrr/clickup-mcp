import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ErroEsperado } from '../src/core/erros.ts';
import {
  apagarBackup,
  backupDoDia,
  manutencao,
  nomeDoBackup,
  registrarChamada,
} from '../src/core/manutencao.ts';
import { planHash } from '../src/core/plano/hash.ts';
import { agregadoDoMes } from '../src/mcp/recursos.ts';
import { montarPlano } from '../src/core/plano/montar.ts';
import { aplicar, type Contexto } from '../src/mcp/tools/aplicar.ts';
import { comoSaida, comoTexto } from '../src/mcp/tools/manutencao.ts';
import { ambienteDeTeste, bancoDeTeste } from './ajuda.ts';
import { clienteFalso, type ClienteFalso } from './ajuda-clickup.ts';

/** O ambiente da suíte: a raiz deste repo, resolvida uma vez (▲1). */
const AMB = ambienteDeTeste();

const RAIZ = new URL('..', import.meta.url).pathname;
/** Montado em pedaços: a guarda `check:segredo` procura a FORMA de um token. */
const TOKEN = ['pk', '1234567', 'E'.repeat(24)].join('_');
const FP = 'pk_…abc123def456';
const DESTINO = 'space:90177957205';
const START = '2026-11-01';

/**
 * A forma de um token do ClickUp — e **não** a substring `pk_`, que casaria com
 * a impressão digital (`pk_…abc123`), que é guardada de propósito. É a mesma
 * distinção que o `check:segredo` faz, pela mesma razão: uma guarda que reprova
 * a própria documentação é uma guarda que alguém desliga.
 */
const FORMA_DE_TOKEN = /pk_\d{5,}_[A-Za-z0-9]{16,}/;

describe('guardrails (3b.7)', () => {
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

  const clienteOk = () =>
    clienteFalso((caminho, metodo) =>
      caminho.endsWith('/field') && metodo === 'GET' ? { fields: [] } : { id: 'x1' },
    );
  const hash = () =>
    planHash(
      montarPlano({ ambiente: AMB, template: 'sprint', vars: { numero: '12' }, start: START }).plano,
      FP,
    );

  it('`aplicar` sem `confirmar: true` RECUSA, mesmo com o hash certo', async () => {
    const cliente = clienteOk();
    const erro = await pegarErroAsync(async () =>
      aplicar(contexto(cliente), {
        template: 'sprint',
        vars: { numero: '12' },
        start: START,
        destino: DESTINO,
        plan_hash: hash(),
      }),
    );

    expect(erro).toBeInstanceOf(ErroEsperado);
    expect(erro.message).toContain('`confirmar: true`');
    expect(cliente.requisicoes()).toBe(0);
  });

  it('`confirmar: false` também recusa — não é o default que protege', async () => {
    const cliente = clienteOk();
    expect(
      await pegarErroAsync(async () =>
        aplicar(contexto(cliente), {
          template: 'sprint',
          vars: { numero: '12' },
          start: START,
          destino: DESTINO,
          plan_hash: hash(),
          confirmar: false,
        }),
      ),
    ).toBeInstanceOf(ErroEsperado);
    expect(cliente.requisicoes()).toBe(0);
  });

  it('NENHUM token em execucoes, execucao_itens nem chamadas (§12)', async () => {
    const cliente = clienteOk();
    await aplicar(contexto(cliente), {
      template: 'sprint',
      vars: { numero: '12' },
      start: START,
      destino: DESTINO,
      plan_hash: hash(),
      confirmar: true,
      aguardar_segundos: 0,
    });
    await Promise.all(trabalhos);
    registrarChamada(db, { ferramenta: 'aplicar', duracaoMs: 12, ok: true });

    // Varre TODA coluna de TODA tabela: é mais forte que conferir as colunas que
    // a gente lembra de conferir.
    const tabelas = (
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
        .all() as unknown as {
        name: string;
      }[]
    ).map((t) => t.name);

    expect(tabelas).toContain('execucoes');
    expect(tabelas).toContain('execucao_itens');
    expect(tabelas).toContain('chamadas');

    for (const tabela of tabelas) {
      const linhas = db.prepare(`SELECT * FROM ${tabela}`).all() as unknown as Record<string, unknown>[];
      for (const linha of linhas) {
        for (const [coluna, valor] of Object.entries(linha)) {
          if (typeof valor !== 'string') continue;
          expect(FORMA_DE_TOKEN.test(valor), `${tabela}.${coluna} = ${valor}`).toBe(false);
          expect(valor).not.toContain(TOKEN);
        }
      }
    }

    // E a impressão digital ESTÁ lá: é ela que amarra a procedência ao token.
    const fp = db.prepare('SELECT token_fp FROM execucoes LIMIT 1').get() as unknown as { token_fp: string };
    expect(fp.token_fp).toBe(FP);
  });
});

describe('manutenção (3b.6)', () => {
  let db: DatabaseSync;
  let fechar: () => void;
  let dados: string;
  /**
   * O ambiente é **dito**, não induzido por `XDG_DATA_HOME` (▲1). Antes disto o
   * teste mexia na env do processo e desfazia no `afterEach` — e o backup ia
   * para onde `diretorioDeBackups()` resolvesse, que é o que tornava a ordem dos
   * testes capaz de importar.
   */
  let amb: ReturnType<typeof ambienteDeTeste>;

  beforeEach(() => {
    dados = mkdtempSync(join(tmpdir(), 'clickup-mcp-dados-'));
    const t = bancoDeTeste();
    db = t.db;
    fechar = t.fechar;
    amb = ambienteDeTeste({ caminhoDoBanco: t.caminho, diretorioDeBackups: join(dados, 'backups') });
  });

  afterEach(() => {
    fechar();
    rmSync(dados, { recursive: true, force: true });
  });

  it('o backup do dia é feito uma vez, e repetir não refaz', () => {
    const quando = '2026-11-01T12:00:00.000Z';
    apagarBackup(amb, nomeDoBackup(quando));

    const primeiro = backupDoDia(amb, db, quando);
    expect(primeiro.novo).toBe(true);
    expect(primeiro.caminho).toContain('dados-2026-11-01.db');

    // Uma vez por dia basta: o host liga e mata o processo muitas vezes.
    expect(backupDoDia(amb, db, quando).novo).toBe(false);
  });

  it('a retenção apaga chamada velha e NÃO toca na procedência', () => {
    db.prepare(
      `INSERT INTO execucoes (template, template_sha, selo, vars, plan_hash, destino, dry_run, token_fp,
        status, requisicoes, criada_em)
       VALUES ('sprint', 'a', 's', '{}', 'h', 'space:1', 0, 'pk_…x', 'concluida', 8, '2020-01-01T12:00:00.000Z')`,
    ).run();
    db.prepare(
      `INSERT INTO execucao_itens (execucao_id, seq, node_id, verbo, caminho, estado, at)
       VALUES (1, 0, 'list', 'POST', '/x', 'ok', '2020-01-01T12:00:00.000Z')`,
    ).run();
    registrarChamada(db, { ferramenta: 'nova', duracaoMs: 1, ok: true });
    db.prepare(
      "INSERT INTO chamadas (at, ferramenta, duracao_ms, ok) VALUES ('2020-01-01T12:00:00.000Z', 'velha', 1, 1)",
    ).run();

    const r = manutencao(amb, db, '2026-11-01T12:00:00.000Z');

    expect(r.chamadas_apagadas).toBe(1);
    expect(r.chamadas).toBe(1);
    // A procedência de 2020 continua lá: ela não tem retenção, de propósito.
    expect(r.execucoes).toBe(1);
    expect(r.itens_de_execucao).toBe(1);
    expect(comoTexto(comoSaida(r))).toContain('única exceção');
  });

  it('o resumo conta o arquivo, e o texto diz se o backup era de hoje', () => {
    const r = manutencao(amb, db, '2026-11-02T12:00:00.000Z');
    expect(r.backups.length).toBeGreaterThan(0);
    expect(comoTexto(comoSaida(r))).toContain('Backup feito');

    const segundo = manutencao(amb, db, '2026-11-02T12:00:00.000Z');
    expect(comoTexto(comoSaida(segundo))).toContain('já existia');
  });
});

describe('recursos agregados (3b.6, §10.2)', () => {
  let db: DatabaseSync;
  let fechar: () => void;

  beforeEach(() => {
    const t = bancoDeTeste();
    db = t.db;
    fechar = t.fechar;
    db.prepare(
      `INSERT INTO execucoes (id, template, template_sha, selo, vars, plan_hash, destino, dry_run,
        token_fp, status, requisicoes, criada_em)
       VALUES (1, 'sprint', 'a', 'logos', '{}', 'h', 'space:1', 0, 'pk_…x', 'concluida', 8, '2026-11-01T12:00:00.000Z'),
              (2, 'posts-instagram', 'a', 'logos', '{}', 'h', 'space:1', 0, 'pk_…x', 'parcial', 100, '2026-11-02T12:00:00.000Z'),
              (3, 'sprint', 'a', 'teste', '{}', 'h', 'space:1', 0, 'pk_…x', 'concluida', 8, '2026-10-01T12:00:00.000Z')`,
    ).run();
    db.prepare(
      `INSERT INTO execucao_itens (execucao_id, seq, node_id, verbo, caminho, estado, at)
       VALUES (1, 0, 'list', 'POST', '/x', 'ok', '2026-11-01T12:00:00.000Z'),
              (2, 0, 'list', 'POST', '/x', 'ok', '2026-11-02T12:00:00.000Z'),
              (2, 1, 'task[0]', 'POST', '/x', 'erro', '2026-11-02T12:00:00.000Z'),
              (2, 2, 'task[1]', 'POST', '/x', 'incerto', '2026-11-02T12:00:00.000Z')`,
    ).run();
  });

  afterEach(() => fechar());

  it('o recurso de um mês é AGREGADO, não linha crua', () => {
    const a = agregadoDoMes(db, '2026-11');
    expect(a).toEqual({
      mes: '2026-11',
      execucoes: 2,
      concluidas: 1,
      parciais: 1,
      escritas: 2,
      requisicoes: 108,
      falhas: 1,
      incertas: 1,
      templates: ['posts-instagram', 'sprint'],
    });
    // Outubro é outro mês, e não entra.
    expect(agregadoDoMes(db, '2026-10').execucoes).toBe(1);
  });

  it('mês sem execução devolve zeros, não erro', () => {
    expect(agregadoDoMes(db, '2030-01')).toMatchObject({ execucoes: 0, requisicoes: 0, templates: [] });
  });
});

describe('o log não leva token (§12)', () => {
  it('o servidor sobe com token e NADA com a forma de token sai em stderr', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-log-'));
    try {
      mkdirSync(join(dir, 'clickup-mcp'), { recursive: true });
      const arquivo = join(dir, 'clickup-mcp', 'token');
      writeFileSync(arquivo, TOKEN, { mode: 0o600 });
      chmodSync(arquivo, 0o600);

      const stderr = await subirEChamar(dir, join(dir, 'dados.db'));

      // O log fala do token (origem, impressão digital) — o que ele não faz é
      // levar o valor.
      expect(stderr).toContain('token encontrado');
      expect(FORMA_DE_TOKEN.test(stderr), stderr).toBe(false);
      expect(stderr).not.toContain(TOKEN);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 15_000);
});

function subirEChamar(config: string, banco: string): Promise<string> {
  return new Promise((resolver, rejeitar) => {
    const filho = spawn('node', ['dist/server.js', '--stdio'], {
      cwd: RAIZ,
      env: {
        ...process.env,
        XDG_CONFIG_HOME: config,
        CLICKUP_MCP_DB: banco,
        CLICKUP_MCP_LOG_LEVEL: 'debug',
        CLICKUP_TOKEN: '',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stderr = '';
    filho.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    filho.on('error', rejeitar);

    const enviar = (o: unknown) => filho.stdin.write(`${JSON.stringify(o)}\n`);
    enviar({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'teste', version: '0' },
      },
    });
    setTimeout(() => {
      enviar({ jsonrpc: '2.0', method: 'notifications/initialized' });
      enviar({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'meu_acesso', arguments: {} } });
    }, 600);
    setTimeout(() => {
      filho.kill();
      resolver(stderr);
    }, 2000);
  });
}

async function pegarErroAsync(f: () => Promise<unknown>): Promise<Error> {
  try {
    await f();
  } catch (e) {
    return e as Error;
  }
  throw new Error('esperava um erro, e não houve nenhum');
}
