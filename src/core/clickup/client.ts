/**
 * O cliente do ClickUp, **ponto único** de saída para a API (§8). Nasceu na
 * tarefa 1.4 com o mínimo (▲9) e a 3a.1 o completa: retry, 429 e paginação.
 *
 * O que é definitivo:
 *
 * - **`Authorization` sem `Bearer`.** Token pessoal vai cru. Com `Bearer` a API
 *   responde 401, e o sintoma parece token errado.
 * - **`fetch` e relógio injetáveis.** É o que permite testar 429 e retry sem
 *   rede e sem esperar de verdade.
 * - **Status vira frase**: 401 é problema de token, 404 é de id, 429 é de ritmo —
 *   três ações diferentes para quem leu a mensagem.
 *
 * Três decisões da 3a.1 que não se deduzem do código:
 *
 * 1. **`GET` e `PUT` repetem; `POST` de criação não** (§8.8). Repetir um `POST`
 *    que talvez tenha funcionado é como se cria tarefa duplicada — e o ClickUp
 *    não tem transação para desfazer. Quem decide o que fazer com um `POST`
 *    incerto é a 3b, que marca o item como `incerto` e reconcilia na retomada.
 * 2. **O 429 espera até o `X-RateLimit-Reset`, clampado entre 1 e 60 s.** Sem o
 *    teto, um `Reset` absurdo (ou um relógio errado) penduraria o processo; sem o
 *    piso, a repetição seria imediata e tomaria outro 429.
 * 3. **O balde é consumido por TENTATIVA, não por chamada lógica** — divergência
 *    deliberada do `cota.py`, que não contava as repetições internas. Cada
 *    tentativa é uma requisição de verdade no teto do ClickUp, e não contá-la é
 *    justamente como o balde deixa de proteger numa sequência de 5xx.
 */
import { ErroEsperado } from '../erros.ts';
import type { Balde } from './balde.ts';
import { RELOGIO_REAL, type Relogio } from './balde.ts';

export const BASE_PADRAO = 'https://api.clickup.com/api/v2';

/**
 * Falha vinda do ClickUp, com o que o chamador precisa para **decidir**: um 4xx
 * é recusa (nada foi criado), e rede caída ou 5xx num `POST` é **incerto** — a
 * requisição pode ter chegado. É essa diferença que o §8.8 transforma em
 * política: `incerto` nunca é repetido cegamente, é reconciliado na retomada.
 */
export class ErroDoClickUp extends ErroEsperado {
  readonly status: number | undefined;
  readonly deRede: boolean;

  constructor(mensagem: string, dica: string | undefined, dados: { status?: number; deRede?: boolean }) {
    super(mensagem, dica);
    this.name = 'ErroDoClickUp';
    this.status = dados.status;
    this.deRede = dados.deRede ?? false;
  }

  /** O resultado de uma escrita que pode ter acontecido do outro lado. */
  get incerto(): boolean {
    return this.deRede || (this.status !== undefined && this.status >= 500);
  }
}

/** Quantas vezes uma leitura é repetida depois da primeira falha. */
export const TENTATIVAS_PADRAO = 3;

export type Parametros = Readonly<Record<string, string | number | boolean>>;

export type Buscador = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string },
) => Promise<Response>;

export interface ClienteClickUp {
  get<T>(caminho: string, params?: Parametros): Promise<T>;
  post<T>(caminho: string, corpo?: unknown): Promise<T>;
  /**
   * Como o `post`, mais o **status observado**.
   *
   * Existe desde a fase 4d, e por um motivo estreito: `cobrancas.http` é coluna
   * de procedência append-only, e gravar `200` fixo no caminho de sucesso é a
   * coluna afirmando o que ninguém mediu — um `201` do `POST /task/{id}/comment`
   * ficaria registrado como `200`, sem conserto depois. Quem só precisa do corpo
   * continua usando `post`.
   */
  postComStatus<T>(caminho: string, corpo?: unknown): Promise<{ readonly dados: T; readonly status: number }>;
  put<T>(caminho: string, corpo: unknown): Promise<T>;
  /**
   * **Existe só para a limpeza do teste de integração real** (3b.8), que apaga
   * o que criou. Nenhuma ferramenta MCP o expõe, e isso é decisão de escopo:
   * não há, em nenhuma versão deste produto, ferramenta que apague algo no
   * ClickUp. Está aqui porque a alternativa — o teste chamando `fetch` direto —
   * sairia do ponto único e perderia o balde e o retry justamente na hora de
   * limpar.
   */
  apagar<T>(caminho: string): Promise<T>;
  /**
   * Todas as páginas de um endpoint paginado por `last_page`, concatenadas pela
   * chave dada (`tasks`). Para quando a lista inteira é o que se quer.
   */
  todasAsPaginas<T>(caminho: string, chave: string, params?: Parametros): Promise<readonly T[]>;
  /** Quantas requisições este cliente fez — o que a estimativa de §8.2 confere. */
  requisicoes(): number;
  /** Quanto tempo foi passado esperando ficha ou `Reset`, em ms. */
  esperou(): number;
}

export function criarCliente(opcoes: {
  readonly token: string;
  readonly base?: string;
  readonly buscador?: Buscador;
  readonly balde?: Balde | undefined;
  readonly relogio?: Relogio;
  readonly tentativas?: number;
  /**
   * A frase de §2.3, que o 401 repete. Vem de fora porque ela tem o caminho do
   * arquivo de token dentro, e esse caminho é ambiente — que o núcleo não lê (▲1).
   */
  readonly ondePorOToken?: string;
}): ClienteClickUp {
  const base = opcoes.base ?? BASE_PADRAO;
  const buscar: Buscador = opcoes.buscador ?? ((url, init) => fetch(url, init));
  const relogio = opcoes.relogio ?? RELOGIO_REAL;
  const maxTentativas = opcoes.tentativas ?? TENTATIVAS_PADRAO;
  let contador = 0;
  let esperado = 0;

  async function requisitarComStatus<T>(
    metodo: string,
    caminho: string,
    corpo?: unknown,
  ): Promise<{ dados: T; status: number }> {
    const url = `${base}${caminho}`;
    // `POST` de criação não repete (§8.8): duplicar tarefa é pior que falhar.
    const repetivel = metodo !== 'POST';
    let resposta: Response | undefined;

    for (let tentativa = 0; ; tentativa += 1) {
      if (opcoes.balde) esperado += await opcoes.balde.consumir();
      contador += 1;

      try {
        resposta = await buscar(url, {
          method: metodo,
          headers: {
            Authorization: opcoes.token,
            'Content-Type': 'application/json',
          },
          ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
        });
      } catch (erro) {
        if (!repetivel || tentativa >= maxTentativas) {
          throw new ErroDoClickUp(
            `não foi possível falar com o ClickUp (${metodo} ${caminho}).`,
            `A rede recusou a conexão: ${erro instanceof Error ? erro.message : String(erro)}` +
              (repetivel ? ` (depois de ${tentativa + 1} tentativas)` : ''),
            { deRede: true },
          );
        }
        esperado += await esperar(relogio, recuo(tentativa));
        continue;
      }

      opcoes.balde?.observarCabecalhos({
        remaining: numero(resposta, 'x-ratelimit-remaining'),
        resetEmSegundos: numero(resposta, 'x-ratelimit-reset'),
        cortado: resposta.status === 429,
      });

      if (resposta.status === 429 && repetivel && tentativa < maxTentativas) {
        esperado += await esperar(relogio, esperaDoReset(resposta, relogio, tentativa));
        continue;
      }
      if (resposta.status >= 500 && repetivel && tentativa < maxTentativas) {
        esperado += await esperar(relogio, recuo(tentativa));
        continue;
      }
      break;
    }

    if (!resposta.ok) throw erroDeStatus(resposta.status, metodo, caminho, opcoes.ondePorOToken);

    const texto = await resposta.text();
    if (texto.trim() === '') return { dados: {} as T, status: resposta.status };
    try {
      return { dados: JSON.parse(texto) as T, status: resposta.status };
    } catch {
      throw new ErroEsperado(
        `o ClickUp respondeu ${resposta.status} em ${metodo} ${caminho}, mas o corpo não é JSON.`,
        'Normalmente é página de erro do proxy, não resposta da API.',
      );
    }
  }

  async function requisitar<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
    return (await requisitarComStatus<T>(metodo, caminho, corpo)).dados;
  }

  function comParametros(caminho: string, params?: Parametros): string {
    if (params === undefined || Object.keys(params).length === 0) return caminho;
    const busca = new URLSearchParams();
    // Booleano vai como 'true'/'false', que é o que a API espera (archived=false).
    for (const [k, v] of Object.entries(params)) busca.set(k, String(v));
    return `${caminho}${caminho.includes('?') ? '&' : '?'}${busca.toString()}`;
  }

  return {
    get: <T>(caminho: string, params?: Parametros) => requisitar<T>('GET', comParametros(caminho, params)),
    post: <T>(caminho: string, corpo?: unknown) => requisitar<T>('POST', caminho, corpo ?? {}),
    postComStatus: <T>(caminho: string, corpo?: unknown) =>
      requisitarComStatus<T>('POST', caminho, corpo ?? {}),
    put: <T>(caminho: string, corpo: unknown) => requisitar<T>('PUT', caminho, corpo),
    apagar: <T>(caminho: string) => requisitar<T>('DELETE', caminho),

    async todasAsPaginas<T>(caminho: string, chave: string, params?: Parametros): Promise<readonly T[]> {
      const tudo: T[] = [];
      for (let pagina = 0; ; pagina += 1) {
        const dados = await requisitar<Record<string, unknown>>(
          'GET',
          comParametros(caminho, { ...params, page: pagina }),
        );
        const itens = (dados[chave] ?? []) as T[];
        tudo.push(...itens);
        // `last_page` ausente é tratado como última: endpoint que não pagina não
        // deve virar laço infinito por omissão de campo.
        if (dados['last_page'] !== false || itens.length === 0) return tudo;
      }
    },

    requisicoes: () => contador,
    esperou: () => esperado,
  };
}

/** Recuo exponencial do `client.py`: 1 s, 2 s, 4 s. */
function recuo(tentativa: number): number {
  return 2 ** tentativa * 1000;
}

async function esperar(relogio: Relogio, ms: number): Promise<number> {
  await relogio.dormir(ms);
  return ms;
}

/**
 * Quanto esperar depois de um 429: até o `X-RateLimit-Reset` (epoch em segundos),
 * **clampado entre 1 e 60 s**. Sem cabeçalho utilizável, cai no recuo.
 */
function esperaDoReset(resposta: Response, relogio: Relogio, tentativa: number): number {
  const reset = numero(resposta, 'x-ratelimit-reset');
  if (reset === undefined) return recuo(tentativa);
  const faltam = reset * 1000 - relogio.agora();
  return Math.min(Math.max(faltam, 1000), 60_000);
}

function numero(resposta: Response, cabecalho: string): number | undefined {
  const bruto = resposta.headers.get(cabecalho);
  if (bruto === null || !/^\d+$/.test(bruto.trim())) return undefined;
  return Number(bruto.trim());
}

function erroDeStatus(
  status: number,
  metodo: string,
  caminho: string,
  ondePorOToken: string | undefined,
): ErroDoClickUp {
  const onde = `${metodo} ${caminho}`;
  const como = (mensagem: string, dica?: string) => new ErroDoClickUp(mensagem, dica, { status });

  if (status === 401) {
    return como(`o ClickUp recusou o token (401 em ${onde}).`, ondePorOToken);
  }
  if (status === 403) {
    return como(
      `o token não tem permissão para ${onde} (403).`,
      'O token é pessoal: ele alcança o que a pessoa dele alcança no ClickUp, nada além.',
    );
  }
  if (status === 404) {
    return como(
      `o ClickUp não achou o que ${onde} pediu (404).`,
      'Normalmente é id de space, folder ou lista que não existe mais — ou que pertence a outro workspace.',
    );
  }
  if (status === 429) {
    return como(
      `o ClickUp cortou por ritmo (429 em ${onde}), e as repetições não bastaram.`,
      'O teto é de 100 requisições por minuto por token, e o mesmo token é usado pela CLI e pelo ' +
        'dashboard. Espere um minuto e repita.',
    );
  }
  if (status >= 500) {
    return como(
      `o ClickUp respondeu ${status} em ${onde}, e as repetições não bastaram.`,
      'É erro do lado deles.',
    );
  }
  return como(`o ClickUp respondeu ${status} em ${onde}.`);
}
