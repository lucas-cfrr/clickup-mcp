import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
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

  aplicarSchema(db);
  return db;
}

export function aplicarSchema(db: DatabaseSync): void {
  const caminho = join(raizDoRepo(), 'schema', 'schema.sql');
  db.exec(readFileSync(caminho, 'utf8'));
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
