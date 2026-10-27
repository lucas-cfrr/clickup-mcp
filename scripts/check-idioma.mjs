#!/usr/bin/env node
/**
 * Prosa em pt-BR (§9.3) — a restrição que o escopo admite não ter guarda.
 *
 * ## O que esta guarda cobre, e o que ela NÃO cobre
 *
 * Cobre **prosa**: comentário, JSDoc, e nada mais. Não julga idioma de
 * identificador, e a razão é medida, não estética: a §9.3 pede "identificador em
 * inglês" e o código deste repo é majoritariamente pt-BR (`lerSelos`,
 * `resolverAmbiente`, `variaveisNecessarias`, `ehErroEsperado`), com alguns
 * ingleses (`buildPlan`, `applyTemplate`). Uma guarda que exigisse inglês
 * reprovaria quase todo o `src/` no dia em que nascesse — e o conserto seria
 * renomear meio repo, não escrever melhor. A divergência entre a regra escrita e
 * a prática está registrada em `docs/idioma.md`, onde é decisão, não achado.
 *
 * ## A heurística, declarada
 *
 * Por bloco de comentário: tira trecho entre crases (identificador e nome de
 * campo de API são inglês legítimo), tira URL, e conta palavra funcional inglesa
 * — `the`, `and`, `with`, `this`, `from`, `when`, `which`, `should`, `because`,
 * `are`, `were`, `their`, `these`. Fora da lista, de propósito: `for` (também é
 * "se for" em pt-BR), `a`, `no`, `e`, `is` e `in`, que colidem com pt-BR ou com
 * pedaço de identificador.
 *
 * Reprova o bloco com 3 ou mais ocorrências. O número foi calibrado
 * rodando `--medir` sobre o repo inteiro até dar zero: guarda que reprova
 * trabalho legítimo é guarda que alguém desliga, e desligada ela não protege
 * nada.
 *
 * ## A saída de emergência
 *
 * `// idioma: en` na primeira linha do bloco. É para citar mensagem de erro de
 * API, título de issue e trecho de documentação alheia — não para escrever
 * comentário novo em inglês.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// `CLICKUP_MCP_RAIZ` é a mesma saída que `check-templates.mts` usa: é o que deixa o
// meta-teste plantar a violação numa raiz TEMPORÁRIA, em vez de sujar este repo.
const RAIZ = process.env['CLICKUP_MCP_RAIZ'] ?? new URL('..', import.meta.url).pathname;
// `apps/` entrou na fase 4: o fonte das dashes é prosa deste repo como qualquer outro.
const ONDE = ['apps', 'src', 'scripts', 'tests'];
const LIMIAR = 3;
const INGLESAS =
  /\b(the|and|with|this|that|from|when|which|should|because|are|were|their|these|those|would|will|about|only|other|also|into|than|been|does|doesn't|don't)\b/g;

function* arquivos(dir) {
  let entradas;
  try {
    entradas = readdirSync(dir);
  } catch {
    return;
  }
  for (const nome of entradas) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) {
      // `tests/golden/` é referência byte-exata: formatador nenhum e guarda
      // nenhuma mexem nela, e o que há lá dentro não é prosa.
      if (nome === 'node_modules' || nome === 'dist' || nome === 'golden') continue;
      yield* arquivos(caminho);
    } else if (/\.(ts|mts|js|mjs)$/.test(nome)) {
      yield caminho;
    }
  }
}

/** Blocos de comentário consecutivos, com a linha em que cada um começa. */
function blocos(texto) {
  const achados = [];
  let atual;
  texto.split('\n').forEach((linha, i) => {
    const limpa = linha.trim();
    const ehComentario =
      limpa.startsWith('//') || limpa.startsWith('*') || limpa.startsWith('/*') || limpa === '*/';
    if (!ehComentario) {
      if (atual) achados.push(atual);
      atual = undefined;
      return;
    }
    const prosa = limpa.replace(/^(\/\/+|\/\*+|\*+\/?)/, '').trim();
    if (!atual) atual = { linha: i + 1, prosa: [] };
    atual.prosa.push(prosa);
  });
  if (atual) achados.push(atual);
  return achados;
}

function contar(prosa) {
  const texto = prosa
    .join(' ')
    .replace(/`[^`]*`/g, ' ') // identificador, nome de campo de API, caminho
    .replace(/https?:\/\/\S+/g, ' ')
    .toLowerCase();
  return (texto.match(INGLESAS) ?? []).length;
}

const medir = process.argv.includes('--medir');
const problemas = [];
const medidas = [];

for (const dir of ONDE) {
  for (const caminho of arquivos(join(RAIZ, dir))) {
    for (const bloco of blocos(readFileSync(caminho, 'utf8'))) {
      if (bloco.prosa[0]?.startsWith('idioma: en')) continue;
      const quantas = contar(bloco.prosa);
      if (medir && quantas > 0) medidas.push({ onde: `${relative(RAIZ, caminho)}:${bloco.linha}`, quantas });
      if (quantas >= LIMIAR) {
        problemas.push(
          `${relative(RAIZ, caminho)}:${bloco.linha}: ${quantas} palavras inglesas no bloco — ` +
            `"${bloco.prosa.join(' ').slice(0, 70)}…"`,
        );
      }
    }
  }
}

if (medir) {
  medidas.sort((a, b) => b.quantas - a.quantas);
  for (const m of medidas.slice(0, 20)) process.stderr.write(`${m.quantas}\t${m.onde}\n`);
  process.stderr.write(`(limiar atual: ${LIMIAR})\n`);
  process.exit(0);
}

if (problemas.length > 0) {
  process.stderr.write(
    'prosa em inglês onde o repo escreve pt-BR (§9.3):\n  ' +
      problemas.join('\n  ') +
      '\n\nIdentificador em inglês é outra conversa, e esta guarda não a tem: ver docs/idioma.md.\n' +
      'Citação de mensagem alheia se marca com `// idioma: en` na primeira linha do bloco.\n',
  );
  process.exit(1);
}
process.stderr.write('ok: a prosa de apps/, src/, scripts/ e tests/ está em pt-BR\n');
