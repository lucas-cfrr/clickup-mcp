#!/usr/bin/env node
/**
 * Procedência de arquivo copiado de outro repo (§9.3), nas DUAS direções.
 *
 * O risco é a deriva silenciosa: um arquivo copiado do `barca-db` que conserta um
 * bug lá e continua errado aqui, sem ninguém notar. `docs/copias.md` existe para
 * isso — e, sem guarda, uma lista é exatamente o tipo de documento que fica para
 * trás na terceira cópia.
 *
 * As duas direções importam por motivos diferentes:
 *   1. linha na tabela sem cabeçalho no arquivo → quem abre o arquivo não sabe
 *      que ele é cópia, que é a situação que a lista deveria impedir;
 *   2. cabeçalho no arquivo sem linha na tabela → a lista deixa de ser o lugar
 *      onde se pergunta "o que já veio de fora?".
 *
 * O casamento é pela FORMA INTEIRA, com data — `origem: <...> @ DD/MM/AAAA` —, e
 * não pela substring `origem:`: `origem` é palavra comum neste código (origem do
 * token, origem da variável, `origem: 'env'`) e aparece em nove arquivos que não
 * são cópia de nada. É o mesmo cuidado de `check-sem-segredo.mjs`, que procura a
 * forma `pk_<dígitos>_<alfanum>` em vez da substring `pk_`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { CABECALHO_DE_ORIGEM } from './regras-de-guarda.mjs';

// `CLICKUP_MCP_RAIZ` é a mesma saída que `check-templates.mts` usa: é o que deixa o
// meta-teste plantar a violação numa raiz TEMPORÁRIA, em vez de sujar este repo.
const RAIZ = process.env['CLICKUP_MCP_RAIZ'] ?? new URL('..', import.meta.url).pathname;
const LISTA = join(RAIZ, 'docs', 'copias.md');
const ONDE_PROCURAR = ['src', 'scripts', 'tests'];
// Cabeçalho é cabeçalho: vale nas primeiras linhas, e não em qualquer lugar do
// arquivo. Sem esse limite, um teste que CITA um cabeçalho numa string viraria
// "cópia não declarada" — e guarda que reprova o teste dela mesma é guarda que
// alguém desliga.
const LINHAS_DE_CABECALHO = 20;

const cabecalho = (texto) => texto.split('\n').slice(0, LINHAS_DE_CABECALHO).join('\n');

/**
 * A tabela de `docs/copias.md`: `| arquivo | origem | copiado em | o que mudou |`.
 * O caminho vem entre crases na primeira coluna, e a data na terceira.
 */
function linhasDaLista() {
  const texto = readFileSync(LISTA, 'utf8');
  const linhas = [];
  for (const linha of texto.split('\n')) {
    if (!linha.startsWith('|')) continue;
    const colunas = linha.split('|').map((c) => c.trim());
    // colunas[0] é o vazio antes do primeiro `|`
    const arquivo = /`([^`]+)`/.exec(colunas[1] ?? '')?.[1];
    const data = /(\d{2}\/\d{2}\/\d{4})/.exec(colunas[3] ?? '')?.[1];
    if (arquivo && data) linhas.push({ arquivo, data });
  }
  return linhas;
}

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
      if (nome === 'node_modules' || nome === 'dist' || nome === 'golden') continue;
      yield* arquivos(caminho);
    } else if (/\.(ts|mts|js|mjs|sql)$/.test(nome)) {
      yield caminho;
    }
  }
}

const problemas = [];
const naLista = linhasDaLista();

for (const { arquivo, data } of naLista) {
  let texto;
  try {
    texto = readFileSync(join(RAIZ, arquivo), 'utf8');
  } catch {
    problemas.push(`${arquivo}: está em docs/copias.md e não existe mais — tire a linha da tabela`);
    continue;
  }
  const achado = CABECALHO_DE_ORIGEM.exec(cabecalho(texto));
  if (!achado) {
    problemas.push(
      `${arquivo}: está em docs/copias.md e não tem o cabeçalho ` +
        '`origem: <repo> <caminho> @ DD/MM/AAAA` dentro do arquivo',
    );
    continue;
  }
  if (achado[1] !== data) {
    problemas.push(
      `${arquivo}: cabeçalho diz ${achado[1]} e docs/copias.md diz ${data} — ` +
        'uma das duas datas está errada, e é a data que diz contra o que comparar',
    );
  }
}

const listados = new Set(naLista.map((l) => l.arquivo));
for (const dir of ONDE_PROCURAR) {
  for (const caminho of arquivos(join(RAIZ, dir))) {
    const texto = readFileSync(caminho, 'utf8');
    if (!CABECALHO_DE_ORIGEM.test(cabecalho(texto))) continue;
    const curto = relative(RAIZ, caminho);
    if (!listados.has(curto)) {
      problemas.push(`${curto}: tem cabeçalho de origem e não está na tabela de docs/copias.md`);
    }
  }
}

if (problemas.length > 0) {
  process.stderr.write(
    'a lista de cópias e os arquivos discordam (§9.3):\n  ' +
      problemas.join('\n  ') +
      '\n\nA lista é a mitigação da deriva silenciosa; lista errada é pior que lista nenhuma.\n',
  );
  process.exit(1);
}
process.stderr.write(`ok: ${naLista.length} cópia(s) com procedência conferida nas duas direções\n`);
