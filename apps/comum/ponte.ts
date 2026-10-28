/*
 * A ponte entre um app deste repo e o host — o único lugar onde a mecânica
 * obrigatória do §3.2 do escopo está escrita.
 *
 * Ela existe para que cada view (plano, execucao, selo_grade, conferencia) não
 * repita — e não erre — as duas causas comuns de "a chamada aparece e o app
 * não":
 *
 *   1. **handler depois do `connect`**. O host manda o `ui/notifications/tool-result`
 *      logo após o handshake; quem registra o `ontoolresult` DEPOIS perde o
 *      primeiro dado e a tela nasce vazia. Aqui o handler é argumento de
 *      `conectar`, então a ordem não depende de quem escreve a view.
 *   2. **altura zero**. O `autoResize` do `App` cuida disso via `ResizeObserver`,
 *      e o `min-height` do `tokens.css` garante que haja o que reportar antes de
 *      o primeiro dado chegar.
 *
 * E a restrição que não se negocia: **o app não faz `fetch` para nada**. Não há
 * `ui.domain` em servidor local stdio, então não há origem estável e não há API
 * nossa para chamar — todo dado entra por `ontoolresult` ou por
 * `app.callServerTool()`, que o host encaminha pela conexão MCP já aberta.
 */
import type { CallToolResult } from '@modelcontextprotocol/client';
import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
  type McpUiHostContext,
  PostMessageTransport,
} from '@modelcontextprotocol/ext-apps';

/** A versão vai no `clientInfo` do handshake; é o que o host mostra ao depurar. */
const VERSAO = '0.1.0';

export interface OpcoesDeConexao {
  /** O nome da view — `plano`, `execucao`, … Entra no `clientInfo` do handshake. */
  readonly nome: string;
  /** Chamado a cada resultado de ferramenta que o host encaminha. Registrado ANTES do `connect`. */
  readonly aoReceberResultado: (resultado: CallToolResult) => void;
}

/**
 * Cria o `App`, registra os handlers, aplica o tema do host e só então conecta.
 *
 * Devolve o `App` para a view poder chamar `callServerTool` — que é o único
 * caminho de escrita e de recarga, e o que faz a dash de execução não gastar
 * ficha do ClickUp (§3.3).
 */
export async function conectar(opcoes: OpcoesDeConexao): Promise<App> {
  const app = new App({ name: `clickup-mcp/${opcoes.nome}`, version: VERSAO }, {});

  app.ontoolresult = (resultado) => {
    opcoes.aoReceberResultado(resultado);
  };
  app.onhostcontextchanged = (contexto) => {
    aplicarAparencia(contexto);
  };

  await app.connect(new PostMessageTransport(window.parent, window.parent));
  aplicarAparencia(app.getHostContext());
  return app;
}

/**
 * Tema e variáveis do host.
 *
 * De propósito **não** usa o `applyHostFonts`: ele injeta o CSS de fonte do host,
 * que pode trazer `@font-face` apontando para fora — e a CSP do iframe é
 * deny-by-default (armadilha 3), então o resultado seria uma fonte que não
 * carrega e um texto que pisca. As famílias de reserva do `tokens.css` são do
 * sistema, e essas existem lá dentro.
 */
function aplicarAparencia(contexto: McpUiHostContext | undefined): void {
  if (contexto === undefined) return;
  if (contexto.theme !== undefined) applyDocumentTheme(contexto.theme);
  if (contexto.styles?.variables !== undefined) applyHostStyleVariables(contexto.styles.variables);
}

/**
 * O `structuredContent` do resultado, que é onde está o dado.
 *
 * O `content` de texto também vem, e é ele que o modelo lê — mas o app lê o
 * estruturado, porque a projeção `snake_case` do `outputSchema` é o contrato
 * (§3.4: o texto é o contrato para quem NÃO tem app; o app é a segunda leitura
 * do mesmo dado).
 */
export function estruturado<T>(resultado: CallToolResult): T | undefined {
  return resultado.structuredContent as T | undefined;
}

/**
 * O `content` de texto concatenado — a reserva de quando a ferramenta falhou.
 *
 * **Não é a mesma coisa nos dois caminhos, e isso foi medido** (27/10/2026, no
 * modo agente do Claude): o texto que vem por `callServerTool` é o `comoTexto`
 * da ferramenta, em prosa; o que vem por `ontoolresult` é o `structuredContent`
 * serializado em JSON. Quem é dono do bloco de texto encaminhado é o host, não
 * nós.
 *
 * A consequência para as views 4.2–4.5: **leia `estruturado()`, nunca este
 * texto**, para montar tela. O `texto()` serve para mostrar falha e para depurar
 * — e o §3.4 continua de pé do mesmo jeito, porque lá o texto é o que vai para
 * QUEM NÃO TEM APP, e esse caminho não passa pelo host do iframe.
 */
export function texto(resultado: CallToolResult): string {
  return (resultado.content ?? [])
    .map((bloco) => (bloco.type === 'text' ? bloco.text : `[${bloco.type}]`))
    .join('\n');
}

/**
 * Escreve um erro na tela, porque no iframe **não há console que alguém leia** —
 * e o `no-console` do oxlint vale aqui também. Erro que só vai para o console do
 * sandbox é erro que ninguém vê.
 */
export function mostrarErro(alvo: HTMLElement, erro: unknown): void {
  const frase = erro instanceof Error ? erro.message : String(erro);
  alvo.replaceChildren(elemento('div', { classe: 'cu-erro', texto: frase }));
}

/**
 * Monta elemento sem `innerHTML`: **dado do ClickUp é texto de terceiro.**
 *
 * Nome de tarefa, de lista e de pessoa vem da API, e `innerHTML` com isso é
 * injeção de HTML dentro do iframe — que a CSP contém, mas não precisa conter.
 * `textContent` é o caminho curto e é o único que estas views usam.
 */
export function elemento(
  etiqueta: string,
  opcoes: {
    readonly classe?: string;
    readonly texto?: string;
    readonly filhos?: readonly (HTMLElement | string)[];
    /** Atributo `title`, que é a dica de mouse — onde a data ISO completa cabe. */
    readonly dica?: string;
  } = {},
): HTMLElement {
  const no = document.createElement(etiqueta);
  if (opcoes.classe !== undefined) no.className = opcoes.classe;
  if (opcoes.texto !== undefined) no.textContent = opcoes.texto;
  if (opcoes.dica !== undefined) no.title = opcoes.dica;
  for (const filho of opcoes.filhos ?? []) no.append(filho);
  return no;
}
