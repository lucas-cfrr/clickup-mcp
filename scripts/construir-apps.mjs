#!/usr/bin/env node
/**
 * Constrói os MCP Apps (fase 4) — um build de `vite` POR view, de propósito.
 *
 * O `vite-plugin-singlefile` só desliga o code splitting quando o build tem UMA
 * entrada; com várias, ele deixa o Rollup partir o código e o chunk
 * compartilhado (aqui, `apps/comum/`) sai como arquivo separado — o HTML
 * continuaria com um `import` para fora e o "arquivo único" seria mentira. Como
 * a CSP do iframe é deny-by-default (armadilha 3), essa mentira não aparece em
 * build nenhum: aparece como app que não renderiza, no host de outra pessoa.
 *
 * Daí o laço: uma entrada por vez, cinco builds de ~1 s. A guarda do resultado é
 * tests/apps.test.ts, que lê o HTML construído e reprova `src=`/`href=` externo.
 *
 * Escreve em `stderr`: este script não roda dentro do servidor, mas o repo tem
 * uma regra só sobre `stdout` (§2.2) e um script que a respeita é um script que
 * se pode canalizar sem pensar.
 */
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const RAIZ_DOS_APPS = new URL('../apps/', import.meta.url);
const SAIDA = new URL('../dist/apps/', import.meta.url);

/** As views são os `.html` da raiz de `apps/`; `apps/comum/` é código compartilhado, não view. */
function viewsDeApp() {
  return readdirSync(RAIZ_DOS_APPS)
    .filter((nome) => nome.endsWith('.html'))
    .map((nome) => nome.replace(/\.html$/, ''))
    .sort();
}

async function construir(nome) {
  await build({
    root: fileURLToPath(RAIZ_DOS_APPS),
    configFile: false,
    logLevel: 'warn',
    plugins: [viteSingleFile()],
    build: {
      outDir: fileURLToPath(SAIDA),
      emptyOutDir: false,
      // `es2022` por causa do `await` no topo do módulo da view: o handshake do
      // host é assíncrono e envolvê-lo numa IIFE só esconderia a ordem que o
      // §3.2 exige (handler antes do `connect`).
      target: 'es2022',
      rollupOptions: { input: fileURLToPath(new URL(`${nome}.html`, RAIZ_DOS_APPS)) },
    },
  });
}

const views = viewsDeApp();
for (const nome of views) {
  await construir(nome);
  process.stderr.write(`ok: dist/apps/${nome}.html\n`);
}
process.stderr.write(`${views.length} app(s) construído(s) — arquivo único, zero origem externa\n`);
