/**
 * Ao fim do turno, se o turno tocou `src/`: roda o portão do CI em segundo plano
 * e, se reprovar, ACORDA o modelo com a saída em vez de deixar o repo quebrado.
 *
 * Roda com `async` e `asyncRewake` de propósito. `tsc` custa segundos, e um hook
 * que bloqueia o `Stop` por segundos é um hook que alguém desliga na terceira
 * vez — o mesmo motivo pelo qual o `biome` saiu do repo e o `oxfmt` entrou:
 * ferramenta que incomoda é ferramenta contornada. Em falha, o código 2 faz a
 * saída voltar para o modelo; em sucesso, não diz nada.
 *
 * Não roda a suíte inteira: `pnpm test` sobe servidor em processo filho e fala
 * com SQLite, e isso é `/guardas` a pedido, não a cada parada.
 */
import { spawnSync } from 'node:child_process';
import { RAIZ } from './comum.mjs';

const mudou = (spawnSync('git', ['status', '--porcelain', '--', 'src', 'schema', 'selos', 'templates'], {
  cwd: RAIZ,
  encoding: 'utf8',
}).stdout ?? '').trim();

if (!mudou) process.exit(0);

const etapas = [
  ['typecheck', [RAIZ + '/node_modules/typescript/bin/tsc', '-p', 'tsconfig.json', '--noEmit']],
  ['check:core', ['scripts/check-core-puro.mjs']],
  ['check:stdout', ['scripts/check-sem-stdout.mjs']],
  ['check:segredo', ['scripts/check-sem-segredo.mjs']],
  ['check:templates', ['--experimental-strip-types', 'scripts/check-templates.mts']],
  ['check:idioma', ['scripts/check-idioma.mjs']],
];

const reprovaram = [];
for (const [nome, argumentos] of etapas) {
  const r = spawnSync(process.execPath, argumentos, { cwd: RAIZ, encoding: 'utf8' });
  if (r.status !== 0) reprovaram.push(`${nome}:\n${(r.stderr || r.stdout || '').trim()}`);
}

if (reprovaram.length === 0) process.exit(0);

process.stderr.write(
  `o turno mexeu em src/ e o portão do CI reprova como está:\n\n${reprovaram.join('\n\n')}\n\n` +
    'Isto é o que o CI vai dizer no PR. Conserte antes de encerrar.\n',
);
process.exit(2);
