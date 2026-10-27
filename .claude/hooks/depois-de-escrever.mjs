/**
 * Depois de escrever, roda a guarda pertinente AO CAMINHO e devolve o resultado
 * para o modelo ler no mesmo turno. Não bloqueia nada.
 *
 * A divisão de trabalho com `antes-de-escrever.mjs` é proposital: lá a decisão é
 * por regex, sobre o pedaço que está entrando, e por isso pode recusar; aqui a
 * guarda roda sobre o repo como ele ficou — é ela que sabe que o `selos.yaml`
 * inteiro deixou de validar, ou que o template não monta mais plano. Reprovar
 * isso como "deny" seria recusar uma escrita por causa de outra.
 *
 * Só roda a guarda que o caminho pede: `pnpm check` inteiro a cada `Edit` é
 * segundos de espera por arquivo, e hook lento é hook desligado.
 */
import { spawnSync } from 'node:child_process';
import { caminhoRelativo, contar, entrada, passar, RAIZ } from './comum.mjs';

const { tool_input: alvo } = await entrada();
const caminho = caminhoRelativo(alvo);
if (!caminho) passar();

/** `[prefixo do caminho, script, argumentos extras]` — a ordem importa: a primeira que casar vale. */
const GUARDAS = [
  ['src/core/', 'check-core-puro.mjs'],
  ['src/', 'check-sem-stdout.mjs'],
  ['templates/', 'check-templates.mts'],
  ['selos/', 'check-templates.mts'],
  ['schema/alteracoes/', 'check-migration-numbering.mjs'],
  ['package.json', 'check-dependencias.mjs'],
  ['docs/copias.md', 'check-copias.mjs'],
];

const aRodar = [];
for (const [prefixo, script] of GUARDAS) {
  if (caminho.startsWith(prefixo)) {
    aRodar.push(script);
    break;
  }
}
// O segredo não tem prefixo: um token colado no README é o caso que a guarda existe para pegar.
aRodar.push('check-sem-segredo.mjs');

const saidas = [];
for (const script of aRodar) {
  const argumentos = script.endsWith('.mts')
    ? ['--experimental-strip-types', `scripts/${script}`]
    : [`scripts/${script}`];
  const r = spawnSync(process.execPath, argumentos, { cwd: RAIZ, encoding: 'utf8' });
  if (r.status !== 0) saidas.push(`${script} reprovou:\n${(r.stderr ?? '').trim()}`);
}

// Formata o que acabou de ser escrito — menos em tests/golden/, que é byte-exato.
if (/^(src|scripts|tests)\//.test(caminho) && !caminho.startsWith('tests/golden/')) {
  spawnSync(process.execPath, ['node_modules/oxfmt/bin/oxfmt', caminho], { cwd: RAIZ });
}

if (saidas.length > 0) {
  contar(
    'PostToolUse',
    `As guardas do repo reprovaram depois desta escrita (o CI vai reprovar igual):\n\n${saidas.join('\n\n')}`,
  );
}
passar();
