/*
 * `diagnostico_de_app` — a ferramenta que renderiza o andaime da fase 4.
 *
 * Ela existe por um motivo prático: **andaime que não se consegue renderizar não
 * é andaime**. Nenhum app aparece num host sem uma ferramenta que o aponte, então
 * sem esta ferramenta a 4.1 só estaria conferida por teste de arquivo — e o que
 * o B3 mediu em 27/10/2026 foi o exemplo oficial da Anthropic, não o nosso.
 *
 * E ela segue a regra de ouro do §3.4 pelo caminho mais curto possível: o texto
 * **é** a resposta inteira. Quem está no Claude Code, que não renderiza app
 * nenhum, recebe em prosa exatamente o que o app mostraria — inclusive a
 * pergunta que mais custa tempo, que é se o host declarou a extensão de UI.
 */
import { z } from 'zod';
import { type Diagnostico, diagnostico } from '../apps.ts';

export const SAIDA = z.object({
  host: z.string(),
  extensao_de_ui: z.boolean(),
  mime: z.string(),
  apps: z.array(z.object({ nome: z.string(), uri: z.string(), bytes: z.number() })),
});

export { diagnostico };
export type { Diagnostico };

export function comoTexto(saida: Diagnostico): string {
  const linhas = [
    `Host: ${saida.host}`,
    `Extensão de UI declarada pelo host: ${saida.extensao_de_ui ? 'sim' : 'não'}`,
    `Mime do recurso: ${saida.mime}`,
    `Apps registrados (${saida.apps.length}):`,
    ...saida.apps.map((app) => `  ${app.nome} → ${app.uri} (${app.bytes} bytes)`),
  ];
  if (!saida.extensao_de_ui) {
    linhas.push(
      '',
      'O host NÃO declarou a extensão `io.modelcontextprotocol/ui`, então nenhuma dash vai ' +
        'renderizar aqui — o Claude Code é assim por projeto. Toda ferramenta deste servidor ' +
        'responde completa em texto (§3.4 do escopo); a dash é segunda leitura, nunca a única.',
    );
  }
  return linhas.join('\n');
}
