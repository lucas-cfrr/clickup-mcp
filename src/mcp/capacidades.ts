/**
 * As capacidades que o servidor declara no `initialize`.
 *
 * A extensão de UI é declarada **incondicionalmente**, e já aqui na fase 0,
 * antes de existir app nenhum. O motivo é concreto: a extensão é NEGOCIADA —
 * o host só a usa se cliente **e** servidor declararem suporte no campo
 * `extensions`, e servidor que não declara é a causa-raiz já confirmada de
 * "a chamada aparece e o app não" (§3.2 do PROJETO.md, e a issue
 * anthropics/claude-ai-mcp#165). Declarar sem ter app é inofensivo;
 * esquecer de declarar depois custa uma tarde de depuração.
 */
export const EXTENSAO_DE_UI = 'io.modelcontextprotocol/ui';

export const CAPACIDADES = {
  tools: {},
  resources: {},
  extensions: { [EXTENSAO_DE_UI]: {} },
} as const;
