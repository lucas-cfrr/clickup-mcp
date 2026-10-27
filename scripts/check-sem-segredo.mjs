#!/usr/bin/env node
/**
 * Segredo nunca em arquivo rastreado (§9.3) — inclusive nos trechos de config
 * do README, que é justamente onde um token de exemplo real acaba colado.
 *
 * Procura a forma de um token do ClickUp (`pk_<dígitos>_<alfanumérico longo>`),
 * não a substring `pk_`: o escopo inteiro fala de `pk_` em prosa, e uma guarda
 * que reprova a própria documentação é uma guarda que alguém desliga.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FORMA_DO_TOKEN } from './regras-de-guarda.mjs';

const RAIZ = new URL('..', import.meta.url).pathname;
const TOKEN = FORMA_DO_TOKEN;

// `--others --exclude-standard` inclui o que ainda não foi commitado e não está no
// .gitignore. Sem isso a guarda passa na máquina (onde o arquivo é novo) e reprova
// no CI (onde já está rastreado) — foi o que aconteceu em 23/10/2026.
const rastreados = [
  ...new Set(
    execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
      cwd: RAIZ,
      encoding: 'utf8',
    })
      .split('\n')
      .filter(Boolean),
  ),
];

const problemas = [];
for (const caminho of rastreados) {
  let texto;
  try {
    texto = readFileSync(join(RAIZ, caminho), 'utf8');
  } catch {
    continue; // binário ou arquivo removido
  }
  texto.split('\n').forEach((linha, i) => {
    if (TOKEN.test(linha)) problemas.push(`${caminho}:${i + 1}`);
  });
}

if (problemas.length > 0) {
  process.stderr.write(
    'há o que parece ser um token do ClickUp em arquivo versionado:\n  ' +
      problemas.join('\n  ') +
      '\n\nRevogue o token no ClickUp antes de qualquer outra coisa — ele já está no histórico do git.\n',
  );
  process.exit(1);
}
process.stderr.write(`ok: nenhum token em ${rastreados.length} arquivos versionados\n`);
