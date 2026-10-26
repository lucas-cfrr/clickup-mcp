/**
 * Tarefa 3a.2: o balde de fichas — porte do `cota.py`/`limite.py`, com uma
 * mudança que o MCP local obriga.
 *
 * **O estado é persistido** (§8.7). No serviço Python o balde vivia em memória
 * porque havia um processo só, de vida longa. Aqui o host liga e mata o processo
 * o tempo todo (§2.4), e **o minuto não reinicia junto**: um balde que nasce
 * cheio depois de uma execução que gastou 90 requisições no minuto anterior
 * estoura o teto do ClickUp na primeira chamada. Daí a tabela `balde`, uma linha
 * por impressão digital de token.
 *
 * Consequência da persistência: o relógio é **de parede**, não monotônico. É o
 * único relógio que sobrevive a reinício. O preço é que ele pode pular (NTP), e
 * por isso tempo negativo é tratado como zero.
 *
 * Duas regras herdadas, as duas deliberadas:
 *
 * - **Rajada de 1/4 do ritmo.** Com 85/min a capacidade é 21: em qualquer janela
 *   de 60 s passam no máximo ~1,25 × o ritmo, o que cabe nos 100 do ClickUp com
 *   folga para a leitura da conversa.
 * - **Sem ficha, a chamada ESPERA em vez de falhar.** Quem chama já decidiu
 *   aplicar; devolver erro de ritmo transferiria para a pessoa um problema que o
 *   programa sabe resolver sozinho esperando dois segundos.
 *
 * E a autoridade é o servidor: `X-RateLimit-Remaining` **rebaixa** a conta local
 * quando vem menor, porque o mesmo `pk_` é usado pela CLI e pelo dashboard.
 */
import type { DatabaseSync } from 'node:sqlite';
import { ErroEsperado } from '../erros.ts';

/** O ritmo sustentado: ~85/min, com reserva de ~15 para leitura (§8.7). */
export const RITMO_PADRAO = 85;

export interface Relogio {
  /** Milissegundos desde a época. De parede, de propósito. */
  agora(): number;
  dormir(ms: number): Promise<void>;
}

export const RELOGIO_REAL: Relogio = {
  agora: () => Date.now(),
  dormir: (ms) => new Promise((r) => setTimeout(r, ms)),
};

export interface Balde {
  /** Espera até haver ficha e consome uma. Devolve quanto esperou, em ms. */
  consumir(): Promise<number>;
  /**
   * O que o servidor disse: rebaixa a conta local quando vem menor (§8.7).
   *
   * `cortado` distingue 429 de resposta normal, e **não é detalhe**: o ClickUp
   * manda `X-RateLimit-Reset` em TODA resposta — é o fim da janela, não uma
   * ordem de esperar. Tratar o cabeçalho de um 200 como barreira faria o balde
   * dormir até o fim do minuto depois de cada chamada bem-sucedida.
   */
  observarCabecalhos(dados: {
    readonly remaining?: number | undefined;
    readonly resetEmSegundos?: number | undefined;
    readonly cortado?: boolean;
  }): void;
  /** Para o texto das ferramentas: fichas inteiras agora. */
  fichas(): number;
  readonly capacidade: number;
  readonly ritmoPorMinuto: number;
}

interface LinhaDoBalde {
  fichas: number;
  atualizado_em: string;
  remaining: number | null;
  reset_em: string | null;
}

export function criarBalde(opcoes: {
  readonly db: DatabaseSync;
  readonly tokenFp: string;
  readonly ritmoPorMinuto?: number;
  readonly relogio?: Relogio;
}): Balde {
  const ritmo = opcoes.ritmoPorMinuto ?? ritmoDaEnv();
  const capacidade = Math.max(1, Math.floor(ritmo / 4));
  const porMs = ritmo / 60_000;
  const relogio = opcoes.relogio ?? RELOGIO_REAL;
  const { db, tokenFp } = opcoes;

  const ler = db.prepare('SELECT fichas, atualizado_em, remaining, reset_em FROM balde WHERE token_fp = ?');
  const gravar = db.prepare(
    `INSERT INTO balde (token_fp, fichas, atualizado_em, remaining, reset_em)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (token_fp) DO UPDATE SET
       fichas = excluded.fichas,
       atualizado_em = excluded.atualizado_em,
       remaining = excluded.remaining,
       reset_em = excluded.reset_em`,
  );

  /** Fichas repostas pelo tempo decorrido, limitadas à capacidade. */
  function estado(agora: number): { fichas: number; linha: LinhaDoBalde | undefined } {
    const linha = ler.get(tokenFp) as unknown as LinhaDoBalde | undefined;
    if (linha === undefined) return { fichas: capacidade, linha: undefined };

    const antes = Date.parse(linha.atualizado_em);
    // Relógio de parede pode pular para trás: tempo negativo não repõe nada.
    const decorrido = Number.isFinite(antes) ? Math.max(0, agora - antes) : 0;
    return { fichas: Math.min(capacidade, linha.fichas + decorrido * porMs), linha };
  }

  function salvar(fichas: number, agora: number, linha: LinhaDoBalde | undefined): void {
    gravar.run(
      tokenFp,
      fichas,
      new Date(agora).toISOString(),
      linha?.remaining ?? null,
      linha?.reset_em ?? null,
    );
  }

  return {
    capacidade,
    ritmoPorMinuto: ritmo,

    fichas(): number {
      return Math.floor(estado(relogio.agora()).fichas);
    },

    async consumir(): Promise<number> {
      let esperou = 0;
      for (;;) {
        const agora = relogio.agora();
        const { fichas, linha } = estado(agora);

        // O `reset_em` de um 429 vale acima de tudo: o servidor disse quando a
        // janela reinicia, e a conta local não tem como saber disso.
        const reset =
          linha?.reset_em === null || linha?.reset_em === undefined ? 0 : Date.parse(linha.reset_em);
        if (Number.isFinite(reset) && reset > agora) {
          const espera = Math.min(reset - agora, 60_000);
          esperou += espera;
          await relogio.dormir(espera);
          continue;
        }

        if (fichas >= 1) {
          salvar(fichas - 1, agora, linha);
          return esperou;
        }

        const espera = Math.ceil((1 - fichas) / porMs);
        salvar(fichas, agora, linha);
        esperou += espera;
        await relogio.dormir(espera);
      }
    },

    observarCabecalhos(dados: {
      remaining?: number | undefined;
      resetEmSegundos?: number | undefined;
      cortado?: boolean;
    }): void {
      const { remaining, resetEmSegundos, cortado } = dados;
      const agora = relogio.agora();
      const { fichas, linha } = estado(agora);

      // O `remaining` do servidor é sobre os 100/min dele, e a nossa conta é
      // sobre 85 com rajada de 21. Rebaixar significa: se o servidor diz que
      // sobram menos do que temos, a verdade é a dele.
      const alvo = remaining === undefined ? fichas : Math.min(fichas, remaining);
      // A barreira só nasce de um 429. Fora dele o `reset_em` guardado é mantido
      // (um 429 recente pode ainda estar valendo) e nunca criado — senão o
      // cabeçalho de um 200 faria o balde dormir até o fim do minuto.
      const resetEm =
        cortado === true && resetEmSegundos !== undefined
          ? new Date(resetEmSegundos * 1000).toISOString()
          : (linha?.reset_em ?? null);

      gravar.run(
        tokenFp,
        Math.max(0, alvo),
        new Date(agora).toISOString(),
        remaining ?? linha?.remaining ?? null,
        resetEm,
      );
    },
  };
}

function ritmoDaEnv(): number {
  const bruto = process.env['CLICKUP_RATE_LIMIT']?.trim();
  if (!bruto) return RITMO_PADRAO;
  const n = Number(bruto);
  if (!Number.isFinite(n) || n <= 0) {
    throw new ErroEsperado(
      `CLICKUP_RATE_LIMIT inválido: '${bruto}'.`,
      'É o número de requisições por minuto que o balde sustenta. O teto do ClickUp é 100; o padrão ' +
        `é ${RITMO_PADRAO}, com reserva para a leitura da conversa.`,
    );
  }
  return n;
}
