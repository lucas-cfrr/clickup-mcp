/**
 * Recusa o comando que desfaz uma decisão do repo.
 *
 * A lista é curta de propósito. Hook que recusa muito é hook que alguém desliga,
 * e cada item aqui corresponde a uma decisão escrita — não a um gosto:
 *
 *   - `push` é do humano (B1 de 23/10/2026, §4.4): a ferramenta commita o delta
 *     de selo, e quem empurra é a pessoa. É o que mantém o `master` sem trava de
 *     push sem virar bagunça;
 *   - `--no-verify` é desligar a guarda para fazer o commit passar, que é
 *     exatamente o caminho pelo qual a regra morre;
 *   - `TZ` diferente do pinado faz a paridade reprovar com cara de bug de cálculo
 *     (armadilha 4);
 *   - formatador em `tests/golden/` é apagar a especificação — já aconteceu;
 *   - `DELETE` nas tabelas de registro é procedência perdida, e o schema tem
 *     gatilho contra isso: o hook só evita a surpresa de descobrir pelo gatilho.
 *
 * O assunto do commit é conferido contra o que o `git log` deste repo realmente
 * faz — `escopo: frase em minúscula` —, e não contra um conventional-commit que
 * o repo nunca adotou.
 */
import { FUSO_PINADO } from '../../scripts/regras-de-guarda.mjs';
import { entrada, passar, recusar } from './comum.mjs';

const { tool_input: alvo } = await entrada();
const comando = typeof alvo?.command === 'string' ? alvo.command : '';
if (!comando) passar();

if (/\bgit\b[^&|;]*\bpush\b/.test(comando)) {
  recusar(
    'o `push` é seu, não da ferramenta (B1, §4.4). O delta de selo termina em UM commit e para ' +
      'aí: a grade só passa a valer para todos depois do `git pull` de quem vai usá-la, e quem ' +
      'decide a hora disso é uma pessoa. Imprima o comando e deixe que eu rode com `!`.',
  );
}

if (/--no-verify|--no-gpg-sign\s+--no-verify/.test(comando)) {
  recusar(
    '--no-verify desliga a guarda para o commit passar. Se a guarda está errada, o conserto é a ' +
      'guarda; se está certa, o conserto é o código. "Restrição sem guarda é parágrafo" vale ' +
      'nos dois sentidos.',
  );
}

const fuso = /\bTZ=([^\s]+)/.exec(comando);
if (fuso && fuso[1].replace(/['"]/g, '') !== FUSO_PINADO && /vitest|pnpm\s+test|node_modules\/\.bin/.test(comando)) {
  recusar(
    `TZ=${fuso[1]} faz a suíte reprovar por motivo errado: o cálculo de datas usa meio-dia ` +
      `LOCAL, e fora de ${FUSO_PINADO} a paridade com os golden files quebra inteira, com ` +
      'sintoma de bug de cálculo. O fuso já está pinado em vitest.config.ts — não há o que ' +
      'exportar à mão.',
  );
}

if (/(oxfmt|prettier|biome)\b[^&|;]*tests\/golden/.test(comando)) {
  recusar(
    'formatador nenhum toca tests/golden/: é referência byte-exata do --dry-run do cucli, e ' +
      'reformatar é apagar a especificação. Aconteceu em 23/10/2026, e por isso o diretório está ' +
      'no .prettierignore e tem teste próprio.',
  );
}

if (/\bDELETE\s+FROM\s+(execucoes|execucao_itens|selo_deltas)\b/i.test(comando)) {
  recusar(
    'não há DELETE nas tabelas de registro (§6): registro reescrito por acidente é procedência ' +
      'perdida, e o schema.sql tem gatilho que recusa. A única exceção é a retenção de ' +
      '`chamadas`, declarada no schema com o motivo. Para desfazer, carimbe data ou desative.',
  );
}

const apagaEmArvore = /\brm\s+-[a-zA-Z]*r[a-zA-Z]*f?\b/.test(comando);
const alvoDescartavel = /\/tmp\/|\bnode_modules\b|\bdist\b/.test(comando);
if (apagaEmArvore && !alvoDescartavel) {
  recusar(
    'apagar em árvore fora de /tmp não é passo de trabalho normal aqui. Se é lixo de build, ' +
      '`dist/` se regenera com `pnpm build`; se é banco de teste, ele já nasce em arquivo ' +
      'temporário por teste.',
  );
}

const assunto = /git\s+commit[^\n]*?-m\s*(["'])([\s\S]*?)\1/.exec(comando)?.[2]?.split('\n')[0];
if (assunto) {
  const problema = (() => {
    if (!assunto.includes(': ')) return 'não tem o `escopo: ` que todo commit deste repo tem';
    if (assunto.length > 72) return `tem ${assunto.length} caracteres (o teto é 72)`;
    if (/^[A-Z]/.test(assunto) && !/^[A-Z]\d/.test(assunto)) return 'começa com maiúscula';
    if (assunto.endsWith('.')) return 'termina com ponto';
    return undefined;
  })();
  if (problema) {
    recusar(
      `o assunto "${assunto}" ${problema}. O formato deste repo é \`escopo: frase em pt-BR\`, ` +
        'em minúscula, sem ponto final, até 72 caracteres — como em `fix(planejar): a resposta ' +
        'tinha um campo que o próprio outputSchema proibia` ou `selo(logos): + Kevin em Design`.',
    );
  }
}

passar();
