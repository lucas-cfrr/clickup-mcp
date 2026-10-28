/*
 * O dado de um resultado de ferramenta, e só isso.
 *
 * Mora separado da `ponte.ts` por um motivo de tipo, não de gosto: a ponte toca
 * DOM, e DOM existe só no `apps/tsconfig.json`. Esta parte é pura, então o teste
 * da raiz (`tests/ponte-de-app.test.ts`, que roda no projeto sem `lib: dom`)
 * consegue importá-la — e a recuperação do §"conversa reaberta" abaixo é
 * exatamente o que precisava de teste. A `ponte.ts` reexporta as duas funções,
 * então nenhuma view muda de import.
 */
import type { CallToolResult } from '@modelcontextprotocol/client';

/**
 * O dado do resultado: o `structuredContent`, e — quando ele não vem — o mesmo
 * objeto recuperado do texto.
 *
 * A primeira metade é o contrato: a projeção `snake_case` do `outputSchema` é o
 * que a view lê, porque §3.4 é "o texto é o contrato para quem NÃO tem app; o
 * app é a segunda leitura do mesmo dado".
 *
 * A segunda metade existe por causa de **conversa reaberta**. O host reencaminha
 * o resultado de uma chamada antiga para o iframe remontado, mas o que ele
 * guardou foi o texto — e o `structuredContent` chega `undefined`. Sem a
 * recuperação, a view cai no caminho de erro e **desenha o JSON na tela onde
 * estava o gráfico**, que foi o defeito relatado em 28/10/2026.
 *
 * O que torna a recuperação correta e não um chute: no caminho de
 * `ontoolresult` o texto **é** o `structuredContent` serializado (medido em
 * 27/10/2026; está dito no `texto()` abaixo). Então isto não interpreta prosa —
 * desfaz um `JSON.stringify` que o host fez.
 *
 * O que ela **não** faz: salvar resultado de erro. `isError` sai fora, e texto
 * que não é objeto JSON volta `undefined` — a view mostra a falha, como antes.
 */
export function estruturado<T>(resultado: CallToolResult): T | undefined {
  if (resultado.structuredContent !== undefined) return resultado.structuredContent as T;
  if (resultado.isError === true) return undefined;
  return doTextoSerializado<T>(resultado);
}

/**
 * O objeto por trás do texto, ou `undefined` se o texto não for um.
 *
 * Só aceita objeto: array e escalar não são saída de ferramenta nossa (todo
 * `outputSchema` é `z.object`), e aceitá-los faria a view desenhar meia tela em
 * vez de dizer que não entendeu.
 */
function doTextoSerializado<T>(resultado: CallToolResult): T | undefined {
  const cru = (resultado.content ?? [])
    .filter((bloco) => bloco.type === 'text')
    .map((bloco) => (bloco as { readonly text: string }).text)
    .join('');
  if (cru.trimStart().startsWith('{') === false) return undefined;
  try {
    const lido: unknown = JSON.parse(cru);
    return typeof lido === 'object' && lido !== null && Array.isArray(lido) === false
      ? (lido as T)
      : undefined;
  } catch {
    return undefined;
  }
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
 *
 * É também por ser o estruturado serializado que o `estruturado()` consegue
 * recuperar o objeto daqui quando o host reencaminha resultado de conversa
 * reaberta sem `structuredContent`. Quem faz isso é a ponte, uma vez; a view
 * continua sem nunca montar tela a partir de texto.
 */
export function texto(resultado: CallToolResult): string {
  return (resultado.content ?? [])
    .map((bloco) => (bloco.type === 'text' ? bloco.text : `[${bloco.type}]`))
    .join('\n');
}
