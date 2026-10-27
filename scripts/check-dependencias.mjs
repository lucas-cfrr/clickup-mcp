#!/usr/bin/env node
/**
 * Dependência nova tem justificativa (§9.3), e isso é a metade que faltava.
 *
 * A regra vem do incidente de supply-chain de 20/08/2026, e o que ela compra não
 * é segurança por si: é a conversa acontecer **antes** do `pnpm add`. Dessa
 * regra, metade já tinha guarda — o lockfile commitado e o `--frozen-lockfile`
 * no CI. A outra metade, a linha em `docs/dependencias.md` com motivo,
 * alternativa descartada e data, era revisão humana: a primeira coisa a cair
 * num dia corrido.
 *
 * Confere as duas direções, pelo mesmo motivo de `check-copias.mjs`: pacote no
 * `package.json` sem linha na tabela é dependência que entrou sem conversa;
 * linha na tabela sem pacote no `package.json` é tabela que descreve um repo que
 * não existe mais, e tabela assim ninguém consulta.
 *
 * O que NÃO confere: se o motivo escrito é bom. Isso é revisão de PR, e guarda
 * que tenta julgar prosa é guarda que reprova trabalho legítimo.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// `CLICKUP_MCP_RAIZ` é a mesma saída que `check-templates.mts` usa: é o que deixa o
// meta-teste plantar a violação numa raiz TEMPORÁRIA, em vez de sujar este repo.
const RAIZ = process.env['CLICKUP_MCP_RAIZ'] ?? new URL('..', import.meta.url).pathname;
const TABELA = join(RAIZ, 'docs', 'dependencias.md');

const pkg = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8'));
const declarados = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})];

const texto = readFileSync(TABELA, 'utf8');

/**
 * Os pacotes citados nas tabelas: primeira coluna, entre crases. As linhas de
 * prosa do arquivo também têm crases, então só valem linhas que começam com `|`.
 */
const naTabela = new Set();
for (const linha of texto.split('\n')) {
  if (!linha.startsWith('|')) continue;
  const primeira = linha.split('|')[1] ?? '';
  const nome = /`([^`]+)`/.exec(primeira)?.[1];
  if (nome) naTabela.add(nome);
}

const problemas = [];
for (const pacote of declarados) {
  if (!naTabela.has(pacote)) {
    problemas.push(
      `${pacote}: está no package.json e não tem linha em docs/dependencias.md ` +
        '(motivo, alternativa descartada e data)',
    );
  }
}
for (const pacote of naTabela) {
  if (!declarados.includes(pacote)) {
    problemas.push(`${pacote}: está em docs/dependencias.md e não está no package.json`);
  }
}

if (problemas.length > 0) {
  process.stderr.write(
    'package.json e docs/dependencias.md discordam (§9.3):\n  ' +
      problemas.join('\n  ') +
      '\n\nA tabela é onde a conversa sobre a dependência fica registrada; ' +
      'o lockfile só registra que ela entrou.\n',
  );
  process.exit(1);
}
process.stderr.write(`ok: ${declarados.length} dependência(s) com justificativa em docs/dependencias.md\n`);
