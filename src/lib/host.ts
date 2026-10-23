/**
 * Quem está do outro lado do stdio. Vai para a coluna `host` do registro (§6) e
 * para a resposta de `meu_acesso`.
 *
 * Importa porque o produto roda em mais de um host (D13/§3.6) e o que varia
 * entre eles não é o transporte, é o conjunto de recursos opcionais: o Claude
 * Code não renderiza app e tem teto de resposta de 25 mil tokens; o Desktop
 * renderiza e tem ~150 mil caracteres.
 */
export type NomeDeHost = 'claude-desktop' | 'claude-code' | 'cursor' | 'vscode' | 'outro';

export interface Host {
  readonly nome: NomeDeHost;
  readonly bruto: string;
  /** O host renderiza MCP App? Só o Desktop, entre os que usamos (§3.1). */
  readonly renderizaApp: boolean;
  /** Teto de resposta declarado, em caracteres, para o orçamento de §3.6. */
  readonly tetoDeResposta: number;
}

const DESCONHECIDO = 100_000;

export function identificarHost(nomeDoCliente: string | undefined): Host {
  const bruto = nomeDoCliente ?? '';
  const n = bruto.toLowerCase();

  if (n.includes('claude-code') || n.includes('claude code')) {
    // 25 mil tokens (MAX_MCP_OUTPUT_TOKENS). Em caracteres, a ~3,5 por token e
    // com margem: é o host mais restrito, e é por ele que se orça (§3.6).
    return { nome: 'claude-code', bruto, renderizaApp: false, tetoDeResposta: 80_000 };
  }
  if (n.includes('claude-desktop') || n.includes('claude ai') || n.includes('claude')) {
    return { nome: 'claude-desktop', bruto, renderizaApp: true, tetoDeResposta: 150_000 };
  }
  if (n.includes('cursor')) {
    return { nome: 'cursor', bruto, renderizaApp: false, tetoDeResposta: DESCONHECIDO };
  }
  if (n.includes('vscode') || n.includes('copilot')) {
    return { nome: 'vscode', bruto, renderizaApp: true, tetoDeResposta: DESCONHECIDO };
  }
  return { nome: 'outro', bruto, renderizaApp: false, tetoDeResposta: DESCONHECIDO };
}
