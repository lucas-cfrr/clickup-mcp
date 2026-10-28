/**
 * A guarda do defeito de **conversa reaberta** (28/10/2026).
 *
 * O sintoma era específico e enganoso: o gráfico da dash de status virava JSON
 * na tela. A causa não estava no desenho e sim no dado — ao reabrir, o host
 * reencaminha o resultado da chamada antiga para o iframe remontado, mas o que
 * ele guardou foi o **texto**, e o `structuredContent` chega `undefined`. A view
 * caía no caminho de erro, que imprime o texto cru — e esse texto é o próprio
 * estruturado serializado (a medição de 27/10/2026 no `texto()` da ponte).
 *
 * Por isso o teste é da ponte e não da view: a recuperação mora num lugar só, e
 * é o que faz as três views voltarem a desenhar sem nenhuma delas montar tela a
 * partir de texto.
 */
import type { CallToolResult } from '@modelcontextprotocol/client';
import { describe, expect, it } from 'vitest';
import { estruturado } from '../apps/comum/resultado.ts';

/** O resultado como o host o entrega: texto sempre, estruturado só às vezes. */
function resultado(partes: {
  readonly texto: string;
  readonly estruturado?: object;
  readonly isError?: boolean;
}): CallToolResult {
  return {
    content: [{ type: 'text', text: partes.texto }],
    ...(partes.estruturado === undefined ? {} : { structuredContent: partes.estruturado }),
    ...(partes.isError === undefined ? {} : { isError: partes.isError }),
  } as CallToolResult;
}

describe('estruturado', () => {
  it('prefere o structuredContent quando ele vem', () => {
    const lido = estruturado<{ a: number }>(resultado({ texto: '{"a":2}', estruturado: { a: 1 } }));
    expect(lido).toEqual({ a: 1 });
  });

  it('recupera do texto o objeto que o host serializou — o caso da conversa reaberta', () => {
    const lido = estruturado<{ vencidas: number; por_pessoa: readonly string[] }>(
      resultado({ texto: '{"vencidas":3,"por_pessoa":["Kevin"]}' }),
    );
    expect(lido).toEqual({ vencidas: 3, por_pessoa: ['Kevin'] });
  });

  it('não recupera de prosa: o comoTexto de uma ferramenta não é dado de tela', () => {
    expect(estruturado(resultado({ texto: '3 tarefas vencidas, 1 sem responsável.' }))).toBeUndefined();
  });

  it('não recupera de resultado de erro, mesmo que o texto pareça JSON', () => {
    expect(estruturado(resultado({ texto: '{"frase":"falhou"}', isError: true }))).toBeUndefined();
  });

  it('não aceita array nem escalar: toda saída nossa é objeto', () => {
    expect(estruturado(resultado({ texto: '[1,2]' }))).toBeUndefined();
    expect(estruturado(resultado({ texto: '7' }))).toBeUndefined();
  });

  it('não explode com texto truncado', () => {
    expect(estruturado(resultado({ texto: '{"vencidas":3,"por_pes' }))).toBeUndefined();
  });
});
