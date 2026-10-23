#!/usr/bin/env node
/**
 * A guarda mais importante deste repo (§2.2, §9.3).
 *
 * Num servidor stdio, `stdout` é o canal JSON-RPC. Um `console.log` solto
 * corrompe a conversa com o host, e o sintoma não é um log a mais: é o servidor
 * caindo sem explicação, ou ferramenta que "desaparece".
 *
 * Esta é a guarda estática. A dinâmica — subir o servidor num processo filho e
 * falhar se `stdout` receber byte que não seja JSON-RPC — é
 * tests/stdout-limpo.test.ts, e as duas existem porque pegam coisas diferentes:
 * esta pega o código novo, aquela pega `pino-pretty` ligado por engano.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const RAIZ = new URL('..', import.meta.url).pathname;
const PROIBIDO = [
  /\bconsole\s*\.\s*(log|info|warn|debug|dir|table|trace|count|time|timeEnd|group)\s*\(/,
  /\bprocess\s*\.\s*stdout\s*\.\s*write\s*\(/,
];
// `console.error` escreve em stderr e é aceitável; a lista acima não o inclui.

function* arquivos(dir) {
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) {
      if (nome === 'node_modules' || nome === 'dist') continue;
      yield* arquivos(caminho);
    } else if (/\.(ts|mts|js|mjs)$/.test(nome)) {
      yield caminho;
    }
  }
}

const problemas = [];
let total = 0;
for (const caminho of arquivos(join(RAIZ, 'src'))) {
  total += 1;
  const texto = readFileSync(caminho, 'utf8');
  texto.split('\n').forEach((linha, i) => {
    if (linha.trimStart().startsWith('*') || linha.trimStart().startsWith('//')) return;
    for (const padrao of PROIBIDO) {
      if (padrao.test(linha)) {
        problemas.push(`${relative(RAIZ, caminho)}:${i + 1}: ${linha.trim()}`);
      }
    }
  });
}

if (problemas.length > 0) {
  process.stderr.write(
    'nada em src/ pode escrever em stdout — ele é o canal JSON-RPC (§2.2):\n  ' +
      problemas.join('\n  ') +
      '\n\nUse o logger de src/lib/logger.ts, que escreve em stderr.\n',
  );
  process.exit(1);
}
process.stderr.write(`ok: nenhuma escrita em stdout em src/ (${total} arquivos)\n`);
