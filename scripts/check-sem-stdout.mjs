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
 *
 * A terceira é o hook de `.claude/hooks/antes-de-escrever.mjs`, que recusa
 * ANTES de o arquivo existir, lendo as mesmas regras de
 * `scripts/regras-de-guarda.mjs`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { REGRAS_DE_STDOUT, violacoes } from './regras-de-guarda.mjs';

const RAIZ = new URL('..', import.meta.url).pathname;
// `console.error` escreve em stderr e é aceitável; a tabela de regras não o inclui.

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
  for (const achado of violacoes(readFileSync(caminho, 'utf8'), REGRAS_DE_STDOUT)) {
    problemas.push(`${relative(RAIZ, caminho)}:${achado.linha}: ${achado.texto}`);
  }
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
