import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AGORA, bancoDeTeste, inserirExecucao } from './ajuda.ts';

/**
 * A suíte roda contra o SCHEMA DE VERDADE num arquivo temporário (regime do
 * `parking`): `CHECK`, gatilhos append-only e recusa de `DELETE` exercitados.
 * Sem `scriptedDb` — um teste que grava e relê é mais forte que um que casa a
 * string do SQL.
 */
describe('schema', () => {
  let db: DatabaseSync;
  let fechar: () => void;

  beforeEach(() => {
    const t = bancoDeTeste();
    db = t.db;
    fechar = t.fechar;
  });
  afterEach(() => fechar());

  /**
   * O banco de teste tem de abrir como o de PRODUÇÃO abre, e isto é guarda de
   * uma divergência que já custou CI vermelho: `bancoDeTeste` ligava só
   * `foreign_keys`, então a suíte rodava em journal de rollback com fsync por
   * transação — um plano de 125 nós levava ~2 s de disco e estourava o teto de
   * 5 s sob a paralelização do CI. A única troca permitida é `synchronous`, que
   * compra durabilidade contra queda de energia: nenhum teste afirma isso, e o
   * banco morre no `fechar()`. Qualquer OUTRO pragma que entre em `src/lib/db.ts`
   * e não em `bancoDeTeste` reprova aqui, e não dez minutos depois num PR.
   */
  it('abre com os pragmas de produção, exceto `synchronous`', () => {
    const fonte = readFileSync(join(import.meta.dirname, '..', 'src', 'lib', 'db.ts'), 'utf8');
    const declarados = [...fonte.matchAll(/PRAGMA +(\w+) *= *(\w+)/g)].map((m) => ({
      nome: String(m[1]),
      valor: String(m[2]),
    }));
    // Se a abertura de produção parar de declarar pragma, é esta linha que avisa
    // que a guarda ficou vazia — e guarda vazia é pior que guarda nenhuma.
    expect(declarados.map((d) => d.nome)).toEqual(
      expect.arrayContaining(['journal_mode', 'foreign_keys', 'busy_timeout', 'synchronous']),
    );

    const vivo = (nome: string) => String(Object.values(db.prepare(`PRAGMA ${nome}`).get() ?? {})[0]);
    // `ON`/`OFF` viram 1/0 na leitura; `WAL` volta minúsculo.
    const comoSqliteResponde = (v: string) =>
      v.toUpperCase() === 'ON' ? '1' : v.toUpperCase() === 'OFF' ? '0' : v.toLowerCase();

    for (const { nome, valor } of declarados) {
      if (nome === 'synchronous') continue;
      expect([nome, vivo(nome).toLowerCase()]).toEqual([nome, comoSqliteResponde(valor)]);
    }
  });

  it('STRICT recusa texto em coluna INTEGER', () => {
    expect(() =>
      db
        .prepare('INSERT INTO chamadas (at, ferramenta, duracao_ms, ok) VALUES (?,?,?,?)')
        .run(AGORA, 'meu_acesso', 'banana' as never, 1),
    ).toThrow();
  });

  it('CHECK de booleano recusa valor fora de 0/1', () => {
    expect(() =>
      db
        .prepare('INSERT INTO chamadas (at, ferramenta, duracao_ms, ok) VALUES (?,?,?,?)')
        .run(AGORA, 'meu_acesso', 10, 2),
    ).toThrow(/ok/);
  });

  it('CHECK ... GLOB recusa data que não é ISO-8601', () => {
    expect(() =>
      db
        .prepare('INSERT INTO chamadas (at, ferramenta, duracao_ms, ok) VALUES (?,?,?,?)')
        .run('23/10/2026', 'meu_acesso', 10, 1),
    ).toThrow(/at/);
  });

  it('coluna anulável valida quando preenchida e aceita NULL', () => {
    const id = inserirExecucao(db);
    expect(() => db.prepare('UPDATE execucoes SET terminada_em = ? WHERE id = ?').run('ontem', id)).toThrow(
      /terminada_em/,
    );
    db.prepare('UPDATE execucoes SET terminada_em = ? WHERE id = ?').run(AGORA, id);
  });

  it('execucao_itens é append-only: recusa UPDATE e DELETE', () => {
    const execucao = inserirExecucao(db);
    db.prepare(
      `INSERT INTO execucao_itens (execucao_id, seq, node_id, verbo, caminho, estado, at)
       VALUES (?,?,?,?,?,?,?)`,
    ).run(execucao, 0, 'list', 'POST', '/space/1/list', 'ok', AGORA);

    expect(() => db.exec("UPDATE execucao_itens SET estado = 'erro'")).toThrow(/append-only/);
    expect(() => db.exec('DELETE FROM execucao_itens')).toThrow(/append-only/);
  });

  it('execucoes recusa DELETE', () => {
    inserirExecucao(db);
    expect(() => db.exec('DELETE FROM execucoes')).toThrow(/append-only/);
  });

  it('execucoes aceita UPDATE só de status, requisicoes e terminada_em', () => {
    const id = inserirExecucao(db);
    // O caminho normal: a execução progride.
    db.prepare('UPDATE execucoes SET status = ?, requisicoes = ?, terminada_em = ? WHERE id = ?').run(
      'concluida',
      129,
      AGORA,
      id,
    );
    const linha = db.prepare('SELECT status, requisicoes FROM execucoes WHERE id = ?').get(id);
    expect(linha).toMatchObject({ status: 'concluida', requisicoes: 129 });

    // Reescrever procedência é apagar o que aconteceu.
    for (const sql of [
      "UPDATE execucoes SET template = 'outro' WHERE id = ?",
      "UPDATE execucoes SET plan_hash = 'c' WHERE id = ?",
      "UPDATE execucoes SET token_fp = 'pk_…outro' WHERE id = ?",
      "UPDATE execucoes SET vars = '{}' WHERE id = ?",
    ]) {
      expect(() => db.prepare(sql).run(id)).toThrow(/só status, requisicoes e terminada_em/);
    }
  });

  it('chamadas é a ÚNICA exceção ao não-DELETE, e é a retenção declarada', () => {
    db.prepare('INSERT INTO chamadas (at, ferramenta, duracao_ms, ok) VALUES (?,?,?,?)').run(
      '2026-01-01T00:00:00.000Z',
      'meu_acesso',
      3,
      1,
    );
    expect(() => db.exec("UPDATE chamadas SET ferramenta = 'x'")).toThrow(/append-only/);
    // DELETE passa: é a retenção de 90 dias, e está escrita no schema com o motivo.
    db.exec("DELETE FROM chamadas WHERE at < '2026-06-01T00:00:00.000Z'");
    expect(db.prepare('SELECT count(*) AS n FROM chamadas').get()).toMatchObject({ n: 0 });
  });

  it('foreign_keys está ligado (não é default e não persiste no arquivo)', () => {
    expect(() =>
      db
        .prepare(
          `INSERT INTO execucao_itens (execucao_id, seq, node_id, verbo, caminho, estado, at)
           VALUES (?,?,?,?,?,?,?)`,
        )
        .run(9999, 0, 'list', 'POST', '/x', 'ok', AGORA),
    ).toThrow(/FOREIGN KEY/i);
  });

  it('o mesmo node_id não pode ser gravado duas vezes na mesma execução e seq', () => {
    const execucao = inserirExecucao(db);
    const inserir = () =>
      db
        .prepare(
          `INSERT INTO execucao_itens (execucao_id, seq, node_id, verbo, caminho, estado, at)
           VALUES (?,?,?,?,?,?,?)`,
        )
        .run(execucao, 0, 'list/task[1]', 'POST', '/list/1/task', 'ok', AGORA);
    inserir();
    expect(() => inserir()).toThrow(/UNIQUE/i);
  });
});
