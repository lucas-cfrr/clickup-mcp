import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { aplicarAlteracoes } from '../src/lib/db.ts';
import { AGORA, bancoDeTeste, inserirCobranca, inserirExecucao } from './ajuda.ts';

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

  it('cobrancas é append-only: recusa UPDATE e DELETE (fase 4d)', () => {
    inserirCobranca(db);
    expect(() => db.exec("UPDATE cobrancas SET estado = 'erro'")).toThrow(/append-only/);
    // O DELETE é o mais perigoso dos dois: apagar a linha devolve a tarefa à
    // fila de cobrança, e a pessoa recebe a mesma pergunta outra vez.
    expect(() => db.exec('DELETE FROM cobrancas')).toThrow(/append-only/);
  });

  it('cobrancas valida estado, data e o booleano anulável da menção', () => {
    expect(() => inserirCobranca(db, { estado: 'enviado' })).toThrow(/estado/);
    expect(() => inserirCobranca(db, { venceu_em: '01/10/2026' })).toThrow(/venceu_em/);
    expect(() => inserirCobranca(db, { at: 'ontem' })).toThrow(/at/);
    expect(() => inserirCobranca(db, { dias_vencida: -1 })).toThrow(/dias_vencida/);
    expect(() => inserirCobranca(db, { mencao_resolvida: 2 })).toThrow(/mencao_resolvida/);
    // `STRICT` recusa texto em coluna INTEGER, que é o que o `STRICT` compra.
    expect(() => inserirCobranca(db, { dias_vencida: 'muitos' })).toThrow();

    // NULL em `mencao_resolvida` é legítimo, e é "não conferido" — diferente de
    // 0, que é a menção tendo virado texto.
    const id = inserirCobranca(db, { task_id: 'sem-conferir', mencao_resolvida: null });
    expect(db.prepare('SELECT mencao_resolvida FROM cobrancas WHERE id = ?').get(id)).toMatchObject({
      mencao_resolvida: null,
    });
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

/**
 * O aplicador de alterações (fase 4c, tarefa 5) — **a primeira migração do
 * repo**.
 *
 * O que ele existe para resolver: o `schema.sql` é todo
 * `CREATE TABLE IF NOT EXISTS`, então coluna nova no `CREATE` nunca chega a um
 * banco que já existe. O teste monta exatamente esse banco — com a tabela
 * `execucoes` **sem** a coluna `espec` — e afirma as três coisas que importam:
 * a coluna aparece, rodar de novo não falha, e um banco que já nasceu com ela
 * (pelo `schema.sql`) também passa.
 */
describe('aplicarAlteracoes', () => {
  /**
   * Um banco como era ANTES da 4c, e feito **desfazendo** a 4c sobre o schema de
   * verdade: a coluna cai e o gatilho antigo volta. É mais fiel que escrever um
   * `CREATE TABLE` reduzido à mão — um banco de mentira passaria mesmo se o
   * `schema.sql` e a alteração discordassem, que é justamente o que pode dar
   * errado aqui.
   */
  function bancoAntigo(): { db: DatabaseSync; fechar: () => void } {
    const t = bancoDeTeste();
    t.db.exec('DROP TRIGGER execucoes_update_restrito');
    t.db.exec('ALTER TABLE execucoes DROP COLUMN espec');
    // E a alteração passa a estar pendente de novo, que é a situação de quem
    // abre hoje um arquivo criado na semana passada. O `DROP TRIGGER` aqui é a
    // prova de que a guarda funciona: sem ele o `DELETE` abaixo aborta, e é
    // exatamente isso que ela existe para impedir em produção.
    t.db.exec('DROP TRIGGER alteracoes_aplicadas_sem_delete');
    t.db.exec('DELETE FROM alteracoes_aplicadas');
    return t;
  }

  const colunas = (db: DatabaseSync): string[] =>
    (
      db.prepare('SELECT name FROM pragma_table_info(?)').all('execucoes') as unknown as { name: string }[]
    ).map((c) => c.name);

  it('a coluna `espec` aparece num banco que não a tinha', () => {
    const { db, fechar } = bancoAntigo();
    try {
      expect(colunas(db)).not.toContain('espec');
      aplicarAlteracoes(db);
      expect(colunas(db)).toContain('espec');
    } finally {
      fechar();
    }
  });

  it('rodar duas vezes não falha, e não aplica de novo', () => {
    const { db, fechar } = bancoAntigo();
    try {
      aplicarAlteracoes(db);
      expect(() => aplicarAlteracoes(db)).not.toThrow();

      const aplicadas = db
        .prepare('SELECT nome FROM alteracoes_aplicadas ORDER BY nome')
        .all() as unknown as { nome: string }[];
      expect(aplicadas.map((a) => a.nome)).toEqual(['2026-10-29-execucoes-espec.sql']);
    } finally {
      fechar();
    }
  });

  it('o gatilho da alteração antiga é REFEITO, e não só a coluna', () => {
    // O `CREATE TRIGGER IF NOT EXISTS` do `schema.sql` não substitui gatilho que
    // já existe, então num banco antigo o `execucoes_update_restrito` ficaria
    // sem conhecer a coluna nova — e a coluna que a procedência AFIRMA seria a
    // única reescrevível. É por isso que a alteração tem um `DROP TRIGGER`.
    const { db, fechar } = bancoAntigo();
    try {
      aplicarAlteracoes(db);
      const id = inserirExecucao(db, { template: '(avulso)', espec: '{"list":{"name":"x"}}' });
      expect(() => db.prepare('UPDATE execucoes SET espec = ? WHERE id = ?').run('{"outra":1}', id)).toThrow(
        /só status, requisicoes e terminada_em/,
      );
    } finally {
      fechar();
    }
  });

  it('banco NOVO marca sem executar: o schema.sql já traz o estado final', () => {
    // É o caminho de toda máquina nova, e é o que tira a tolerância a erro do
    // aplicador. Rodar o `ALTER TABLE` aqui estouraria com `duplicate column
    // name`, e como o `db.exec` aborta no primeiro statement que falha, o
    // `DROP`/`CREATE TRIGGER` do mesmo arquivo ficaria para trás — com a linha
    // gravada como aplicada.
    const novo = bancoDeTeste();
    try {
      expect(colunas(novo.db)).toContain('espec');
      const aplicadas = novo.db.prepare('SELECT nome FROM alteracoes_aplicadas').all() as unknown as {
        nome: string;
      }[];
      expect(aplicadas.map((a) => a.nome)).toContain('2026-10-29-execucoes-espec.sql');
      expect(() => aplicarAlteracoes(novo.db, { bancoNovo: true })).not.toThrow();
    } finally {
      novo.fechar();
    }
  });

  it('`alteracoes_aplicadas` é append-only, como as outras tabelas de registro', () => {
    // Um `DELETE` aqui faz toda alteração rodar de novo — e a segunda vez, num
    // banco que já a tem, falha no `ALTER TABLE`. Por isso ela tem gatilho, e
    // por isso `chamadas` continua sendo a única tabela sem ele (§9.3).
    const novo = bancoDeTeste();
    try {
      expect(() => novo.db.exec('DELETE FROM alteracoes_aplicadas')).toThrow(/append-only/);
      expect(() => novo.db.exec("UPDATE alteracoes_aplicadas SET nome = 'x'")).toThrow(/append-only/);
    } finally {
      novo.fechar();
    }
  });

  it('o gatilho de UPDATE restrito passa a proteger a coluna nova', () => {
    const novo = bancoDeTeste();
    try {
      const id = inserirExecucao(novo.db, { template: '(avulso)', espec: '{"list":{"name":"x"}}' });
      // O que a procedência AFIRMA não se reescreve: a espec é parte disso.
      expect(() =>
        novo.db.prepare('UPDATE execucoes SET espec = ? WHERE id = ?').run('{"outra":1}', id),
      ).toThrow(/só status, requisicoes e terminada_em/);
      // E o que muda de estado ao longo da execução continua podendo mudar.
      expect(() =>
        novo.db.prepare('UPDATE execucoes SET status = ? WHERE id = ?').run('aplicando', id),
      ).not.toThrow();
    } finally {
      novo.fechar();
    }
  });
});
