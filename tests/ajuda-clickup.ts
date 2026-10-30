import type { Buscador, ClienteClickUp, Parametros } from '../src/core/clickup/client.ts';
import type { Relogio } from '../src/core/clickup/balde.ts';

/**
 * Relógio falso: o tempo só anda quando alguém dorme. É o que permite testar
 * retry, 429 e o balde **sem esperar de verdade** — sem isto, um teste de três
 * tentativas leva 7 segundos e estoura o limite do vitest.
 */
export interface RelogioFalso extends Relogio {
  readonly dormidas: readonly number[];
  avancar(ms: number): void;
}

export function relogioFalso(inicioIso = '2026-11-01T12:00:00.000Z'): RelogioFalso {
  let agora = Date.parse(inicioIso);
  const dormidas: number[] = [];
  return {
    agora: () => agora,
    dormir: async (ms: number) => {
      dormidas.push(ms);
      agora += ms;
    },
    dormidas,
    avancar: (ms: number) => {
      agora += ms;
    },
  };
}

/** Cliente falso: nenhuma rede, e o contador é o que a estimativa de §8.2 confere. */
export interface ClienteFalso extends ClienteClickUp {
  readonly caminhos: readonly string[];
  readonly corpos: readonly unknown[];
}

/** O status que o cliente falso diz ter observado nos `POST`. */
const STATUS_FALSO = 200;

/** Um corpo fixo, ou uma função que decide o corpo por caminho. */
export type RespostaFalsa = object | ((caminho: string, metodo: string) => unknown);

export function clienteFalso(resposta: RespostaFalsa): ClienteFalso {
  const caminhos: string[] = [];
  const corpos: unknown[] = [];
  const responder = <T>(caminho: string, metodo: string, corpo?: unknown): Promise<T> => {
    caminhos.push(caminho);
    if (corpo !== undefined) corpos.push(corpo);
    return Promise.resolve(
      (typeof resposta === 'function'
        ? (resposta as (c: string, m: string) => unknown)(caminho, metodo)
        : resposta) as T,
    );
  };

  return {
    caminhos,
    corpos,
    get: <T>(caminho: string, params?: Parametros) =>
      responder<T>(params ? `${caminho}?${queryDe(params)}` : caminho, 'GET'),
    post: <T>(caminho: string, corpo?: unknown) => responder<T>(caminho, 'POST', corpo ?? {}),
    postComStatus: async <T>(caminho: string, corpo?: unknown) => ({
      dados: await responder<T>(caminho, 'POST', corpo ?? {}),
      status: STATUS_FALSO,
    }),
    put: <T>(caminho: string, corpo: unknown) => responder<T>(caminho, 'PUT', corpo),
    apagar: <T>(caminho: string) => responder<T>(caminho, 'DELETE'),
    todasAsPaginas: async <T>(caminho: string, chave: string) => {
      const dados = (await responder<Record<string, unknown>>(caminho, 'GET')) ?? {};
      return (dados[chave] ?? []) as T[];
    },
    requisicoes: () => caminhos.length,
    esperou: () => 0,
  };
}

function queryDe(params: Parametros): string {
  const busca = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) busca.set(k, String(v));
  return busca.toString();
}

/** `Buscador` que devolve respostas programadas, uma por tentativa. */
export function buscadorDeRoteiro(roteiro: readonly (() => Response | Promise<Response>)[]): {
  buscador: Buscador;
  chamadas: () => number;
} {
  let i = 0;
  return {
    buscador: async () => {
      const passo = roteiro[Math.min(i, roteiro.length - 1)];
      i += 1;
      if (passo === undefined) throw new Error('roteiro vazio');
      return passo();
    },
    chamadas: () => i,
  };
}

export const resposta = (corpo: unknown, status = 200, cabecalhos: Record<string, string> = {}): Response =>
  new Response(typeof corpo === 'string' ? corpo : JSON.stringify(corpo), { status, headers: cabecalhos });
