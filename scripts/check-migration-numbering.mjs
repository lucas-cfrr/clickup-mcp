#!/usr/bin/env node
/**
 * Alteração de schema com prefixo de DATA, não `NNN_` (§6, §9.3). Copiado do
 * `barca-db` (scripts/dev/check-migration-numbering.mjs), e o motivo de ser data
 * é o de lá: número sequencial colide quando duas pessoas abrem PR na mesma
 * semana, e a colisão só aparece no merge.
 *
 * origem: barca-db scripts/dev/check-migration-numbering.mjs @ 23/10/2026
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(new URL('..', import.meta.url).pathname, 'schema', 'alteracoes');
const FORMATO = /^\d{4}-\d{2}-\d{2}-[a-z0-9-]+\.sql$/;

let arquivos = [];
try {
  arquivos = readdirSync(DIR).filter((n) => n !== '.gitkeep');
} catch {
  process.stderr.write('ok: schema/alteracoes/ ainda não existe\n');
  process.exit(0);
}

const problemas = arquivos.filter((nome) => !FORMATO.test(nome));
if (problemas.length > 0) {
  process.stderr.write(
    'alteração de schema precisa ser AAAA-MM-DD-descricao.sql (não NNN_):\n  ' +
      problemas.join('\n  ') +
      '\n',
  );
  process.exit(1);
}
process.stderr.write(`ok: ${arquivos.length} alteração(ões) de schema com prefixo de data\n`);
