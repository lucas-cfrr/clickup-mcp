/**
 * Recusa a escrita que viola uma das armadilhas, ANTES de o arquivo mudar.
 *
 * Por que antes, se o CI já pega: o laço. A guarda do CI diz "você quebrou isto"
 * dez minutos depois, num PR, com a cabeça já em outro assunto; o hook diz "isto
 * não, e o motivo é este" no momento em que a decisão está sendo tomada. As
 * duas valem: o CI é o que decide se mergeia, e é ele que vale para quem não usa
 * este harness.
 *
 * As regras vêm de `scripts/regras-de-guarda.mjs` — as MESMAS que os
 * `check-*.mjs` usam. Hook com regra própria é a terceira cópia de uma regex que
 * já tem duas.
 */
import {
  FORMA_DO_TOKEN,
  FUSO_PINADO,
  MINIMO_DE_LINHA,
  NOME_DE_ALTERACAO,
  REGRAS_DE_STDOUT,
  REGRAS_DO_NUCLEO,
  violacoes,
} from '../../scripts/regras-de-guarda.mjs';
import { caminhoRelativo, entrada, passar, recusar, textoEscrito } from './comum.mjs';

const { tool_input: alvo } = await entrada();
const caminho = caminhoRelativo(alvo);
const texto = textoEscrito(alvo);
if (!caminho || !texto) passar();

const primeira = (achados) => `${achados[0].motivo} (linha ${achados[0].linha}: ${achados[0].texto})`;

// 1. Golden file é especificação, e reformatar é apagá-la. Aconteceu em 23/10/2026.
if (caminho.startsWith('tests/golden/')) {
  recusar(
    'tests/golden/ é referência BYTE-EXATA do --dry-run do cucli: é a especificação executável do ' +
      'porte, não um teste a atualizar. Quando a paridade reprova, o errado é o TypeScript. ' +
      'Para regerar de verdade, é o cucli que gera — e isso é uma decisão, não uma edição.',
  );
}

// 2. Armadilha 1: num servidor stdio, stdout é o canal JSON-RPC.
if (caminho.startsWith('src/')) {
  const achados = violacoes(texto, REGRAS_DE_STDOUT);
  if (achados.length > 0) {
    recusar(
      `${primeira(achados)}. Em src/, stdout pertence ao protocolo JSON-RPC: o sintoma de um ` +
        'console.log solto não é um log a mais, é o servidor caindo sem explicação ou ferramenta ' +
        'que "desaparece". Use o logger de src/lib/logger.ts, que escreve em stderr. ' +
        '(console.error é aceitável.)',
    );
  }
}

// 3. A fronteira do núcleo — e o ▲1, que entrou no master em 27/10/2026: o núcleo
//    também não lê o ambiente, nem direto nem por `lib/config.ts`.
if (caminho.startsWith('src/core/')) {
  const achados = violacoes(texto, REGRAS_DO_NUCLEO);
  if (achados.length > 0) {
    recusar(
      `${primeira(achados)}. src/core/ não conhece o protocolo e não lê o ambiente (§2, ▲1): ` +
        'a fronteira é o que garante que a ferramenta MCP e o app chamem a MESMA função, e o que ' +
        'o núcleo precisa saber do mundo chega como Ambiente, resolvido na borda.',
    );
  }
}

// 4. O default do pino é stdout. Trocar `pino.destination(2)` por `pino()` derruba o servidor.
if (caminho === 'src/lib/logger.ts' && /\bpino\s*\(/.test(texto) && !texto.includes('destination(2)')) {
  recusar(
    'o logger precisa de pino.destination(2) — o default do pino() sem argumento é stdout, que ' +
      'aqui é o canal JSON-RPC. É a armadilha 1 na sua forma mais silenciosa.',
  );
}

// 5. Prefixo de data, não `NNN_`: número sequencial colide quando duas pessoas abrem PR na mesma semana.
if (caminho.startsWith('schema/alteracoes/') && caminho.endsWith('.sql')) {
  const nome = caminho.slice('schema/alteracoes/'.length);
  if (!NOME_DE_ALTERACAO.test(nome)) {
    recusar(
      `"${nome}" não é AAAA-MM-DD-descricao.sql. O prefixo é data, não NNN_: ` +
        'número sequencial colide quando duas pessoas abrem PR na mesma semana, e a colisão só ' +
        'aparece no merge.',
    );
  }
}

// 6. Segredo em arquivo rastreado — em QUALQUER caminho, inclusive no README.
if (FORMA_DO_TOKEN.test(texto)) {
  recusar(
    'isto tem a forma de um token do ClickUp (pk_<dígitos>_<alfanum>). Token nunca entra em ' +
      'arquivo versionado nem em conversa: ele é pessoal, vale para o workspace inteiro e não ' +
      'expira. O lugar dele é CLICKUP_TOKEN no host ou ~/.config/clickup-mcp/token com modo 600.',
  );
}

// 7. Armadilha 4: as datas usam meio-dia LOCAL, e em UTC a paridade reprova com cara de bug.
if (
  (caminho === 'vitest.config.ts' || caminho === '.github/workflows/ci.yml') &&
  /\bTZ\b/.test(texto) &&
  !texto.includes(FUSO_PINADO)
) {
  recusar(
    `o TZ precisa continuar pinado em ${FUSO_PINADO}. O cálculo de datas combina a data com ` +
      '12:00 LOCAL para o fuso não deslocar o dia exibido no ClickUp; em TZ=UTC a paridade com os ' +
      '21 golden files reprova inteira, com sintoma de bug de cálculo. tests/fuso.test.ts existe ' +
      'para que a falha diga a verdade.',
  );
}

// 8. Armadilha 2: o casamento de linha é por "contém", e por isso linha curta é recusada.
if (caminho === 'selos/selos.yaml') {
  let dentroDaGrade = false;
  for (const linha of texto.split('\n')) {
    if (/^\s{2}grade:\s*$/.test(linha)) {
      dentroDaGrade = true;
      continue;
    }
    if (/^\S/.test(linha)) dentroDaGrade = false;
    if (!dentroDaGrade) continue;
    const nome = /^\s{4}([^\s:][^:]*):\s*$/.exec(linha)?.[1]?.trim();
    if (nome && nome.length < MINIMO_DE_LINHA) {
      recusar(
        `a linha "${nome}" tem menos de ${MINIMO_DE_LINHA} caracteres. O nome da linha casa por ` +
          '"CONTÉM" — `Copy` casa com `Copy`, `Copywriting` e `Copy Combo` —, então uma linha ' +
          '"A" atribuiria aquelas pessoas a TODAS as tarefas do template.',
      );
    }
  }
}

passar();
