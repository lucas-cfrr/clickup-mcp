import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { aplicarSchema } from '../src/lib/db.ts';

/**
 * Banco de teste: arquivo temporário POR TESTE, e o bootstrap **recusa** caminho
 * fora de `tmp` (§9.3). A regra existe porque um caminho errado num teste
 * apagaria o registro de execução de verdade — e aqui é mais fácil de garantir
 * que no v2: não há host remoto a confundir.
 */
export function bancoDeTeste(): { db: DatabaseSync; caminho: string; fechar: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-teste-'));
  const caminho = join(dir, 'dados.db');

  const real = resolve(caminho);
  const temp = resolve(tmpdir());
  if (!real.startsWith(temp)) {
    throw new Error(`teste tentou abrir banco fora de tmp: ${real}`);
  }

  const db = new DatabaseSync(caminho);
  db.exec('PRAGMA foreign_keys = ON');
  aplicarSchema(db);

  return {
    db,
    caminho,
    fechar: () => {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export const AGORA = '2026-10-23T12:00:00.000Z';

export function inserirExecucao(db: DatabaseSync, campos: Partial<Record<string, unknown>> = {}): number {
  const base = {
    template: 'posts-instagram',
    template_sha: 'a'.repeat(64),
    selo: 'logos',
    vars: '{"selo":{"valor":"logos","origem":"argumento"}}',
    plan_hash: 'b'.repeat(64),
    destino: 'space:90177957205',
    dry_run: 1,
    token_fp: 'pk_…abc123def456',
    host: 'claude-code',
    so_usuario: 'lucas',
    status: 'planejada',
    requisicoes: 0,
    criada_em: AGORA,
    ...campos,
  };
  const colunas = Object.keys(base).join(', ');
  const valores = Object.keys(base)
    .map(() => '?')
    .join(', ');
  const stmt = db.prepare(`INSERT INTO execucoes (${colunas}) VALUES (${valores})`);
  const r = stmt.run(...(Object.values(base) as never[]));
  return Number(r.lastInsertRowid);
}
