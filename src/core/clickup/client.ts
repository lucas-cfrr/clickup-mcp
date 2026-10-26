/**
 * O cliente do ClickUp, **ponto único** de saída para a API (§8). A fase 1 usa
 * só o `GET /team`, e é aqui que ele entra em vez de num `fetch` solto, porque
 * a tarefa 3a.1 acrescenta retry, 429 e paginação **neste** arquivo: dois
 * caminhos de rede é como metade do produto fica sem balde.
 *
 * O que já é definitivo, e não muda em 3a.1:
 *
 * - **`Authorization` sem `Bearer`.** Token pessoal do ClickUp vai cru. Com
 *   `Bearer` a API responde 401, e o sintoma parece token errado.
 * - **`fetch` injetável.** A suíte usa cliente falso, e é o que permite testar
 *   429 e retry em 3a.1 sem rede e sem relógio de verdade.
 * - **Status vira frase**, não exceção crua: 401 é problema de token, 404 é de
 *   id, e 429 é de ritmo — três ações diferentes para quem leu a mensagem.
 */
import { ONDE_POR_O_TOKEN } from '../../lib/config.ts';
import { ErroEsperado } from '../erros.ts';

export const BASE_PADRAO = 'https://api.clickup.com/api/v2';

/** O `fetch` que o cliente usa. Injetável para a suíte não tocar a rede. */
export type Buscador = (
  url: string,
  init: { method: string; headers: Record<string, string> },
) => Promise<Response>;

export interface ClienteClickUp {
  /** `GET` num caminho relativo à base, já com o JSON parseado. */
  get<T>(caminho: string): Promise<T>;
  /** Quantas requisições este cliente fez — o que a estimativa de §8.2 confere. */
  requisicoes(): number;
}

export function criarCliente(opcoes: {
  readonly token: string;
  readonly base?: string;
  readonly buscador?: Buscador;
}): ClienteClickUp {
  const base = opcoes.base ?? BASE_PADRAO;
  const buscar: Buscador = opcoes.buscador ?? ((url, init) => fetch(url, init));
  let contador = 0;

  async function requisitar<T>(metodo: string, caminho: string): Promise<T> {
    const url = `${base}${caminho}`;
    contador += 1;

    let resposta: Response;
    try {
      resposta = await buscar(url, {
        method: metodo,
        headers: {
          // Sem `Bearer`: é token pessoal, não OAuth.
          Authorization: opcoes.token,
          'Content-Type': 'application/json',
        },
      });
    } catch (erro) {
      // Rede caída é o caso em que 3a.1 vai tentar 3 vezes. Hoje é frase.
      throw new ErroEsperado(
        `não foi possível falar com o ClickUp (${metodo} ${caminho}).`,
        `A rede recusou a conexão: ${erro instanceof Error ? erro.message : String(erro)}`,
      );
    }

    if (!resposta.ok) throw erroDeStatus(resposta.status, metodo, caminho);

    try {
      return (await resposta.json()) as T;
    } catch {
      throw new ErroEsperado(
        `o ClickUp respondeu ${resposta.status} em ${metodo} ${caminho}, mas o corpo não é JSON.`,
        'Normalmente é página de erro do proxy, não resposta da API.',
      );
    }
  }

  return {
    get: <T>(caminho: string) => requisitar<T>('GET', caminho),
    requisicoes: () => contador,
  };
}

function erroDeStatus(status: number, metodo: string, caminho: string): ErroEsperado {
  const onde = `${metodo} ${caminho}`;
  if (status === 401) {
    return new ErroEsperado(`o ClickUp recusou o token (401 em ${onde}).`, ONDE_POR_O_TOKEN);
  }
  if (status === 403) {
    return new ErroEsperado(
      `o token não tem permissão para ${onde} (403).`,
      'O token é pessoal: ele alcança o que a pessoa dele alcança no ClickUp, nada além.',
    );
  }
  if (status === 404) {
    return new ErroEsperado(
      `o ClickUp não achou o que ${onde} pediu (404).`,
      'Normalmente é id de space, folder ou lista que não existe mais — ou que pertence a outro workspace.',
    );
  }
  if (status === 429) {
    return new ErroEsperado(
      `o ClickUp cortou por ritmo (429 em ${onde}).`,
      'O teto é de 100 requisições por minuto por token. A espera pelo X-RateLimit-Reset e o ' +
        'balde persistido entram na tarefa 3a.2 — até lá, espere um minuto e repita.',
    );
  }
  if (status >= 500) {
    return new ErroEsperado(
      `o ClickUp respondeu ${status} em ${onde}.`,
      'É erro do lado deles. O retry automático entra na tarefa 3a.1.',
    );
  }
  return new ErroEsperado(`o ClickUp respondeu ${status} em ${onde}.`);
}
