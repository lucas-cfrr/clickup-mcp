import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { caminhoDoBanco, garantirDiretorio, raizDoRepo } from './config.ts';
import { logger } from './logger.ts';

/**
 * O banco local. `node:sqlite` é módulo embutido do Node — zero dependência,
 * que é o que o `parking` já usa.
 *
 * Os pragmas são aplicados NA ABERTURA, e não no `schema.sql`, porque
 * `foreign_keys` não é default e **não persiste no arquivo**: quem abrir o
 * arquivo sem ligar o pragma não tem integridade referencial nenhuma.
 */
export function abrirBanco(caminho = caminhoDoBanco()): DatabaseSync {
  garantirDiretorio(dirname(caminho));
  const db = new DatabaseSync(caminho);

  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA synchronous = FULL');

  // A pergunta tem de ser feita **antes** do `aplicarSchema`, que é quem cria as
  // tabelas: depois dele, todo banco parece antigo.
  const nasceuAgora = !temTabela(db, 'execucoes');

  aplicarSchema(db);
  aplicarAlteracoes(db, { bancoNovo: nasceuAgora });
  return db;
}

function temTabela(db: DatabaseSync, nome: string): boolean {
  return (
    db.prepare("SELECT 1 AS sim FROM sqlite_master WHERE type = 'table' AND name = ?").get(nome) !== undefined
  );
}

export function aplicarSchema(db: DatabaseSync): void {
  const caminho = join(raizDoRepo(), 'schema', 'schema.sql');
  db.exec(readFileSync(caminho, 'utf8'));
}

/**
 * As alterações de `schema/alteracoes/`, em ordem — e **sem isto o `schema.sql`
 * não alcança banco que já existe**.
 *
 * O motivo é que o `schema.sql` é todo `CREATE TABLE IF NOT EXISTS`: numa
 * máquina onde o arquivo já nasceu, uma coluna nova no `CREATE` não chega
 * nunca. O `IF NOT EXISTS` acha a tabela, não faz nada, e o código passa a
 * consultar coluna que não está lá. O sintoma — `no such column` — aparece só
 * para quem já usava o produto, e em nenhuma máquina nova.
 *
 * A ordem é **lexicográfica, que é cronológica** porque o prefixo do nome é
 * data (`check:migracoes` é quem garante o formato). Cada arquivo roda uma vez,
 * e `alteracoes_aplicadas` (no `schema.sql`, append-only por gatilho) registra.
 *
 * **`bancoNovo` é o que faz o aplicador não precisar tolerar erro nenhum.** Um
 * banco recém-criado já nasce com tudo pelo `schema.sql`, então rodar as
 * alterações nele é no melhor caso inútil e no pior destrutivo: o
 * `ADD COLUMN` falha com `duplicate column name`, e como `db.exec` aborta no
 * primeiro statement que estoura, **o resto do arquivo não roda** — gatilho que
 * a alteração ia recriar fica para trás, e a linha é gravada como aplicada de
 * qualquer jeito. Era precisamente a armadilha que o comentário deste trecho
 * prometia evitar. Então banco novo **marca sem executar**, e banco antigo
 * executa sem tolerância: qualquer erro sobe.
 */
export function aplicarAlteracoes(db: DatabaseSync, opcoes: { bancoNovo?: boolean } = {}): void {
  const dir = join(raizDoRepo(), 'schema', 'alteracoes');
  let arquivos: string[];
  try {
    arquivos = readdirSync(dir)
      .filter((n) => n.endsWith('.sql'))
      .sort();
  } catch {
    return;
  }

  const jaFoi = db.prepare('SELECT 1 AS sim FROM alteracoes_aplicadas WHERE nome = ?');
  const marcar = db.prepare('INSERT INTO alteracoes_aplicadas (nome, at) VALUES (?, ?)');

  for (const nome of arquivos) {
    if (jaFoi.get(nome) !== undefined) continue;

    if (opcoes.bancoNovo === true) {
      logger.debug({ alteracao: nome }, 'banco novo: o schema.sql já traz o estado final, só marcando');
      marcar.run(nome, agora());
      continue;
    }

    db.exec(readFileSync(join(dir, nome), 'utf8'));
    marcar.run(nome, agora());
  }
}

/**
 * `BEGIN IMMEDIATE`, não `BEGIN`: com WAL e dois processos (duas janelas do
 * host), o `BEGIN` adiado só descobre o conflito no primeiro write, quando já
 * é tarde para repetir a transação inteira.
 */
export function emTransacao<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const resultado = fn();
    db.exec('COMMIT');
    return resultado;
  } catch (erro) {
    try {
      db.exec('ROLLBACK');
    } catch (erroDeRollback) {
      logger.error({ erroDeRollback }, 'falha no ROLLBACK');
    }
    throw erro;
  }
}

/** ISO-8601 em UTC, que é o formato que todo CHECK ... GLOB do schema espera. */
export function agora(): string {
  return new Date().toISOString();
}

/**
 * O banco deste processo, aberto **na primeira vez que alguém precisa** e não no
 * boot. A diferença importa: listar ferramentas, responder `initialize` ou rodar
 * `meu_acesso` não deve criar arquivo nenhum em `~/.local/share` — um servidor
 * stdio é ligado e morto o tempo todo pelo host (§2.4), inclusive só para o host
 * descobrir o que ele oferece.
 */
let bancoAberto: DatabaseSync | undefined;

export function bancoDoServidor(): DatabaseSync {
  bancoAberto ??= abrirBanco();
  return bancoAberto;
}
