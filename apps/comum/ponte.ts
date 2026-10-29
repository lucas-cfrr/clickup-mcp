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
export { estruturado, texto } from './resultado.ts';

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
