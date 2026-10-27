#!/usr/bin/env node
/**
 * A fronteira do núcleo (§2, §9.3): `src/core/` é o plano, os selos, os
 * templates, o cliente, o balde e a validação — e não conhece o protocolo.
 *
 * Isso não é topologia de pacote, é teste: a mesma regra faz a suíte do `cucli`
 * falhar se `cucli/core` usar `print`, `argparse` ou `sys.exit`. Aqui: `core/`
 * não importa a SDK do MCP, não importa de `src/mcp/`, não usa `console.*` e
 * não chama `process.exit`.
 *
 * O motivo de valer a guarda: é o que garante que a ferramenta MCP e o app
 * chamem a MESMA função do core, em vez de duas implementações que divergem.
 *
 * **As duas últimas regras são o ▲1 do `docs/DIVIDA-TECNICA.md`**: o núcleo não
 * lê o ambiente, nem direto (`process.env`) nem pela porta dos fundos
 * (importando `src/lib/config.ts`, que é quem lê). Sem a segunda, a primeira
 * seria teatro — era exatamente por `lib/config.ts` que `destino.ts`,
 * `manutencao.ts` e os dois `arquivo.ts` dependiam de env sem citá-la. O que o
 * núcleo precisa saber do mundo chega como `Ambiente`, resolvido na borda.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const RAIZ = new URL('..', import.meta.url).pathname;
const CORE = join(RAIZ, 'src', 'core');

const REGRAS = [
  [/from\s+['"]@modelcontextprotocol\//, 'importa a SDK do MCP'],
  [/from\s+['"].*\/mcp\//, 'importa de src/mcp/'],
  [/\bconsole\s*\./, 'usa console.*'],
  [/\bprocess\s*\.\s*exit\s*\(/, 'chama process.exit'],
  [/\bprocess\s*\.\s*env\b/, 'lê process.env — receba um Ambiente (▲1)'],
  [/from\s+['"].*\/lib\/config/, 'importa src/lib/config.ts, que é quem lê o ambiente (▲1)'],
];

function* arquivos(dir) {
  let entradas;
  try {
    entradas = readdirSync(dir);
  } catch {
    return; // o core ainda pode não existir na fase 0
  }
  for (const nome of entradas) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) yield* arquivos(caminho);
    else if (nome.endsWith('.ts')) yield caminho;
  }
}

const problemas = [];
for (const caminho of arquivos(CORE)) {
  const texto = readFileSync(caminho, 'utf8');
  texto.split('\n').forEach((linha, i) => {
    if (linha.trimStart().startsWith('*') || linha.trimStart().startsWith('//')) return;
    for (const [padrao, motivo] of REGRAS) {
      if (padrao.test(linha)) problemas.push(`${relative(RAIZ, caminho)}:${i + 1}: ${motivo}`);
    }
  });
}

if (problemas.length > 0) {
  process.stderr.write('src/core/ precisa ficar puro (§2):\n  ' + problemas.join('\n  ') + '\n');
  process.exit(1);
}
process.stderr.write('ok: src/core/ não conhece o protocolo\n');
