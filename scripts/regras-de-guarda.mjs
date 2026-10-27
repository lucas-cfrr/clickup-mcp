/**
 * As regex das guardas, num lugar só.
 *
 * O motivo de existir é o mesmo do `check:core`: a guarda do CI e o hook de
 * `.claude/hooks/` precisam reprovar a MESMA coisa, e duas cópias da mesma regex
 * divergem na primeira vez que alguém conserta uma só. Aqui o `scripts/` é o
 * dono — o harness importa daqui, nunca o contrário: produto não depende de
 * ferramenta de quem edita.
 *
 * Nada neste arquivo lê disco, roda processo ou escreve em canal nenhum: é
 * tabela. Quem varre o repo é cada `check-*.mjs`; quem olha um arquivo só, antes
 * de ele ser escrito, é o hook.
 */

/** Armadilha 1 (§2.2): `stdout` é o canal JSON-RPC. `console.error` vai para stderr e é aceitável. */
export const REGRAS_DE_STDOUT = [
  [
    /\bconsole\s*\.\s*(log|info|warn|debug|dir|table|trace|count|time|timeEnd|group)\s*\(/,
    'escreve em stdout pelo console',
  ],
  [/\bprocess\s*\.\s*stdout\s*\.\s*write\s*\(/, 'escreve em stdout direto'],
];

/**
 * A fronteira do núcleo (§2, §9.3): `src/core/` não conhece o protocolo — e, pelo
 * ▲1, não lê o ambiente nem direto (`process.env`) nem pela porta dos fundos
 * (importando `lib/config.ts`, que é quem lê). Sem a segunda, a primeira seria
 * teatro. O que o núcleo precisa saber do mundo chega como `Ambiente`, resolvido
 * na borda.
 */
export const REGRAS_DO_NUCLEO = [
  [/from\s+['"]@modelcontextprotocol\//, 'importa a SDK do MCP'],
  [/from\s+['"].*\/mcp\//, 'importa de src/mcp/'],
  [/\bconsole\s*\./, 'usa console.*'],
  [/\bprocess\s*\.\s*exit\s*\(/, 'chama process.exit'],
  [/\bprocess\s*\.\s*env\b/, 'lê process.env — receba um Ambiente (▲1)'],
  [/from\s+['"].*\/lib\/config/, 'importa src/lib/config.ts, que é quem lê o ambiente (▲1)'],
];

export const FORMA_DO_TOKEN = /pk_\d{4,}_[A-Za-z0-9]{16,}/;

/**
 * Alteração de schema com prefixo de data, não `NNN_` (§6, §9.3).
 *
 * `scripts/check-migration-numbering.mjs` repete esta regex de propósito: é um
 * arquivo COPIADO do `barca-db` (ver `docs/copias.md`), e cópia que começa a
 * importar daqui deixa de ser comparável com a origem. Quem importa é o hook.
 */
export const NOME_DE_ALTERACAO = /^\d{4}-\d{2}-\d{2}-[a-z0-9-]+\.sql$/;

/**
 * O fuso pinado (armadilha 4): o cálculo de datas usa meio-dia LOCAL, e em UTC a
 * paridade com os golden files reprova com cara de bug de cálculo.
 */
export const FUSO_PINADO = 'America/Sao_Paulo';

/** Armadilha 2: nome de linha com menos de 3 caracteres atribuiria todas as tarefas do template. */
export const MINIMO_DE_LINHA = 3;

/**
 * Linha que é comentário.
 *
 * As guardas pulam comentário de propósito: as armadilhas estão escritas em prosa
 * nos cabeçalhos de `src/`, e uma guarda que não soubesse disso reprovaria a
 * explicação de si mesma.
 */
export function ehComentario(linha) {
  const limpa = linha.trimStart();
  return limpa.startsWith('//') || limpa.startsWith('*') || limpa.startsWith('/*');
}

/**
 * Aplica uma tabela de regras ao texto, linha por linha, pulando comentário.
 * Devolve `{ linha, motivo, texto }` por violação — quem formata é quem chamou,
 * porque a guarda fala em arquivo:linha e o hook fala em frase.
 */
export function violacoes(texto, regras) {
  const achados = [];
  texto.split('\n').forEach((linha, i) => {
    if (ehComentario(linha)) return;
    for (const [padrao, motivo] of regras) {
      if (padrao.test(linha)) achados.push({ linha: i + 1, motivo, texto: linha.trim() });
    }
  });
  return achados;
}

/**
 * O cabeçalho de procedência de arquivo copiado (§9.3), com a data de captura:
 * `origem: barca-db scripts/dev/check-migration-numbering.mjs @ DD/MM/AAAA` — e o
 * exemplo aqui vai com `DD/MM/AAAA` de propósito: com uma data de verdade, este
 * arquivo passaria a parecer uma cópia para a própria `check-copias.mjs`.
 *
 * A data é o que importa casar com `docs/copias.md`: é ela que diz contra qual
 * versão do original comparar quando alguém for conferir a deriva.
 */
export const CABECALHO_DE_ORIGEM = /origem:\s*[^\n]*?@\s*(\d{2}\/\d{2}\/\d{4})/;
