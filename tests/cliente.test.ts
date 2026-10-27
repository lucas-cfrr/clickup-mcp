import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  capacidadeDoBalde,
  criarBalde,
  RITMO_PADRAO,
  ritmoConfigurado,
  TETO_DO_CLICKUP,
} from '../src/core/clickup/balde.ts';
import { criarCliente } from '../src/core/clickup/client.ts';
import { ErroEsperado } from '../src/core/erros.ts';
import { bancoDeTeste } from './ajuda.ts';
import { buscadorDeRoteiro, relogioFalso, resposta } from './ajuda-clickup.ts';

const TOKEN = ['pk', '1234567', 'D'.repeat(24)].join('_');
const FP = 'pk_…abc123def456';
const BASE = 'https://exemplo.invalido';
const AGORA = '2026-11-01T12:00:00.000Z';

describe('cliente: retry, 429 e paginação (3a.1)', () => {
  function cliente(roteiro: readonly (() => Response | Promise<Response>)[], tentativas?: number) {
    const relogio = relogioFalso(AGORA);
    const { buscador, chamadas } = buscadorDeRoteiro(roteiro);
    return {
      relogio,
      chamadas,
      c: criarCliente({
        token: TOKEN,
        base: BASE,
        buscador,
        relogio,
        ...(tentativas === undefined ? {} : { tentativas }),
      }),
    };
  }

  it('repete erro de rede e acerta na quarta, com recuo 1s/2s/4s', async () => {
    const falha = () => Promise.reject(new Error('ECONNRESET'));
    const { c, relogio, chamadas } = cliente([falha, falha, falha, () => resposta({ teams: [] })]);

    await expect(c.get('/team')).resolves.toEqual({ teams: [] });
    expect(chamadas()).toBe(4);
    expect(relogio.dormidas).toEqual([1000, 2000, 4000]);
    // O contador conta TENTATIVAS: são quatro requisições de verdade no teto.
    expect(c.requisicoes()).toBe(4);
    expect(c.esperou()).toBe(7000);
  });

  it('rede que nunca volta falha dizendo quantas tentativas foram', async () => {
    const falha = () => Promise.reject(new Error('ECONNRESET'));
    const { c } = cliente([falha]);
    const erro = (await pegarErro(() => c.get('/team'))) as ErroEsperado;
    expect(erro.frase).toContain('depois de 4 tentativas');
  });

  it('repete 5xx e acerta depois', async () => {
    const { c, chamadas } = cliente([
      () => resposta('', 502),
      () => resposta('', 500),
      () => resposta({ ok: true }),
    ]);
    await expect(c.get('/team')).resolves.toEqual({ ok: true });
    expect(chamadas()).toBe(3);
  });

  it('5xx que não passa diz que as repetições não bastaram', async () => {
    const { c } = cliente([() => resposta('', 503)]);
    expect((await pegarErro(() => c.get('/team'))).message).toContain('as repetições não bastaram');
  });

  it('429 espera até o X-RateLimit-Reset', async () => {
    const reset = Math.floor(Date.parse(AGORA) / 1000) + 10;
    const { c, relogio } = cliente([
      () => resposta('', 429, { 'x-ratelimit-reset': String(reset) }),
      () => resposta({ ok: true }),
    ]);

    await expect(c.get('/team')).resolves.toEqual({ ok: true });
    expect(relogio.dormidas).toEqual([10_000]);
  });

  it('o 429 é clampado entre 1 e 60 s — relógio errado não pendura o processo', async () => {
    const umaHora = Math.floor(Date.parse(AGORA) / 1000) + 3600;
    const { c: longe, relogio: r1 } = cliente([
      () => resposta('', 429, { 'x-ratelimit-reset': String(umaHora) }),
      () => resposta({ ok: true }),
    ]);
    await longe.get('/team');
    expect(r1.dormidas).toEqual([60_000]);

    const passado = Math.floor(Date.parse(AGORA) / 1000) - 500;
    const { c: atras, relogio: r2 } = cliente([
      () => resposta('', 429, { 'x-ratelimit-reset': String(passado) }),
      () => resposta({ ok: true }),
    ]);
    await atras.get('/team');
    expect(r2.dormidas).toEqual([1000]);
  });

  it('429 sem cabeçalho utilizável cai no recuo', async () => {
    const { c, relogio } = cliente([
      () => resposta('', 429, { 'x-ratelimit-reset': 'logo' }),
      () => resposta({}),
    ]);
    await c.get('/team');
    expect(relogio.dormidas).toEqual([1000]);
  });

  it('POST NÃO repete — duplicar tarefa é pior que falhar (§8.8)', async () => {
    const falha = () => Promise.reject(new Error('timeout'));
    const { c, chamadas, relogio } = cliente([falha, () => resposta({ id: 'x' })]);

    await expect(c.post('/list/1/task', { name: 'T' })).rejects.toBeInstanceOf(ErroEsperado);
    expect(chamadas()).toBe(1);
    expect(relogio.dormidas).toEqual([]);
  });

  it('POST com 5xx também não repete', async () => {
    const { c, chamadas } = cliente([() => resposta('', 500), () => resposta({ id: 'x' })]);
    await expect(c.post('/list/1/task', {})).rejects.toBeInstanceOf(ErroEsperado);
    expect(chamadas()).toBe(1);
  });

  it('PUT repete, porque é idempotente', async () => {
    const { c, chamadas } = cliente([() => resposta('', 500), () => resposta({ ok: true })]);
    await expect(c.put('/list/1', { name: 'x' })).resolves.toEqual({ ok: true });
    expect(chamadas()).toBe(2);
  });

  it('o corpo vai como JSON, e o token sem Bearer', async () => {
    const vistos: { url: string; init: { headers: Record<string, string>; body?: string } }[] = [];
    const c = criarCliente({
      token: TOKEN,
      base: BASE,
      relogio: relogioFalso(AGORA),
      buscador: async (url, init) => {
        vistos.push({ url, init });
        return resposta({});
      },
    });

    await c.post('/list/1/task', { name: 'Tarefa' });
    expect(vistos[0]?.init.headers['Authorization']).toBe(TOKEN);
    expect(vistos[0]?.init.body).toBe('{"name":"Tarefa"}');
  });

  it('paginação segue o last_page e incrementa a página', async () => {
    const paginas = [
      () => resposta({ tasks: [{ id: 'a' }], last_page: false }),
      () => resposta({ tasks: [{ id: 'b' }], last_page: false }),
      () => resposta({ tasks: [{ id: 'c' }], last_page: true }),
    ];
    const vistos: string[] = [];
    const c = criarCliente({
      token: TOKEN,
      base: BASE,
      relogio: relogioFalso(AGORA),
      buscador: async (url) => {
        vistos.push(url);
        return (paginas[vistos.length - 1] ?? paginas[2])!();
      },
    });

    const tarefas = await c.todasAsPaginas<{ id: string }>('/list/1/task', 'tasks', { archived: false });
    expect(tarefas.map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(vistos).toEqual([
      `${BASE}/list/1/task?archived=false&page=0`,
      `${BASE}/list/1/task?archived=false&page=1`,
      `${BASE}/list/1/task?archived=false&page=2`,
    ]);
  });

  it('last_page ausente é tratado como última: omissão não vira laço infinito', async () => {
    const { c, chamadas } = cliente([() => resposta({ tasks: [{ id: 'a' }] })]);
    expect(await c.todasAsPaginas('/list/1/task', 'tasks')).toHaveLength(1);
    expect(chamadas()).toBe(1);
  });

  it('corpo vazio num 200 vira objeto vazio, não erro de JSON', async () => {
    const { c } = cliente([() => resposta('', 200)]);
    await expect(c.put('/list/1', {})).resolves.toEqual({});
  });
});

describe('balde de fichas (3a.2)', () => {
  let db: DatabaseSync;
  let fechar: () => void;

  beforeEach(() => {
    const t = bancoDeTeste();
    db = t.db;
    fechar = t.fechar;
  });

  afterEach(() => fechar());

  const balde = (relogio = relogioFalso(AGORA), ritmo = RITMO_PADRAO) =>
    criarBalde({ db, tokenFp: FP, ritmoPorMinuto: ritmo, relogio });

  it('a rajada é 1/4 do ritmo LIMITADA pelo teto — 15 fichas com 85/min', () => {
    const b = balde();
    // 85/4 = 21, mas 85 + 21 = 106 numa janela de 60 s: acima dos 100 do
    // ClickUp. Foi assim que um posts-instagram real tomou 429 na centésima
    // escrita. A rajada passou a ser min(ritmo/4, teto − ritmo) = 15.
    expect(b.capacidade).toBe(15);
    expect(b.ritmoPorMinuto).toBe(85);
    expect(b.fichas()).toBe(15);
  });

  it('a INVARIANTE: capacidade + ritmo nunca passa do teto do ClickUp', () => {
    for (const ritmo of [40, 80, 85, 90, 99]) {
      expect(capacidadeDoBalde(ritmo) + ritmo, `ritmo ${ritmo}`).toBeLessThanOrEqual(TETO_DO_CLICKUP);
    }
    // E o 80 do cota.py continua dando a rajada de 20 que ele usava.
    expect(capacidadeDoBalde(80)).toBe(20);
  });

  it('gasta a rajada sem esperar, e aí passa a esperar o intervalo de uma ficha', async () => {
    const relogio = relogioFalso(AGORA);
    const b = balde(relogio);

    for (let i = 0; i < 15; i += 1) expect(await b.consumir()).toBe(0);
    expect(relogio.dormidas).toEqual([]);

    // 60000/85 = 705,88 ms por ficha.
    expect(await b.consumir()).toBe(706);
  });

  it('SOBREVIVE A REINÍCIO: outro balde no mesmo banco vê a rajada gasta', async () => {
    const relogio = relogioFalso(AGORA);
    const primeiro = balde(relogio);
    for (let i = 0; i < 15; i += 1) await primeiro.consumir();

    // O processo morre e renasce; o minuto não reinicia junto (§8.7).
    const segundo = balde(relogio);
    expect(segundo.fichas()).toBe(0);
    expect(await segundo.consumir()).toBeGreaterThan(0);
  });

  it('o tempo repõe fichas, até a capacidade', async () => {
    const relogio = relogioFalso(AGORA);
    const b = balde(relogio);
    for (let i = 0; i < 15; i += 1) await b.consumir();

    relogio.avancar(10_000); // 10 s a 85/min = 14 fichas
    expect(b.fichas()).toBe(14);

    relogio.avancar(10 * 60_000);
    expect(b.fichas()).toBe(15); // não passa da capacidade
  });

  it('relógio que pula para TRÁS não repõe nada', async () => {
    const relogio = relogioFalso(AGORA);
    const b = balde(relogio);
    for (let i = 0; i < 15; i += 1) await b.consumir();

    relogio.avancar(-60_000);
    expect(b.fichas()).toBe(0);
  });

  it('X-RateLimit-Remaining menor que a conta local REBAIXA o balde (§8.7)', () => {
    const b = balde();
    expect(b.fichas()).toBe(15);

    // O mesmo token é usado pela CLI e pelo dashboard: o servidor sabe mais.
    b.observarCabecalhos({ remaining: 3 });
    expect(b.fichas()).toBe(3);
  });

  it('Remaining MAIOR não levanta o balde: a conta local é o piso de segurança', async () => {
    const relogio = relogioFalso(AGORA);
    const b = balde(relogio);
    for (let i = 0; i < 15; i += 1) await b.consumir();

    b.observarCabecalhos({ remaining: 99 });
    expect(b.fichas()).toBe(0);
  });

  it('só o 429 cria barreira de reset — o cabeçalho de um 200 não', async () => {
    const relogio = relogioFalso(AGORA);
    const b = balde(relogio);
    const resetEm = Math.floor(Date.parse(AGORA) / 1000) + 30;

    // Resposta normal: o reset é só o fim da janela, não uma ordem de esperar.
    b.observarCabecalhos({ remaining: 50, resetEmSegundos: resetEm });
    expect(await b.consumir()).toBe(0);

    // 429: agora é barreira, e a espera é até o reset (clampada em 60 s).
    b.observarCabecalhos({ remaining: 0, resetEmSegundos: resetEm, cortado: true });
    expect(await b.consumir()).toBe(30_000);
  });

  /**
   * O ritmo **configurado** é validado por `ritmoConfigurado`, que recebe o texto
   * cru: quem lê `CLICKUP_RATE_LIMIT` é a borda, e o núcleo não conhece ambiente
   * (▲1). O teste ganhou com isso — não mexe mais na env do processo, que era
   * estado global que tornava a ordem dos testes capaz de importar.
   */
  it('o ritmo configurado é validado, e valor inválido é recusado com frase', () => {
    expect(ritmoConfigurado('40')).toBe(40);
    expect(ritmoConfigurado('  40  ')).toBe(40);
    // Ausente e vazio caem no padrão, que é o que o servidor usa sem config.
    expect(ritmoConfigurado(undefined)).toBe(RITMO_PADRAO);
    expect(ritmoConfigurado('')).toBe(RITMO_PADRAO);

    const erro = pegarErroSync(() => ritmoConfigurado('rápido'));
    expect(erro).toBeInstanceOf(ErroEsperado);
    expect(erro?.message).toContain('CLICKUP_RATE_LIMIT inválido');

    // E ritmo que não cabe abaixo do teto é recusado: com 100, a janela de
    // 60 s já passaria de 100 por causa da rajada.
    expect(pegarErroSync(() => ritmoConfigurado('100'))?.message).toContain('não cabe');
  });

  it('o balde recebe o ritmo pronto, e sem ele cai no padrão', () => {
    expect(criarBalde({ db, tokenFp: FP, ritmoPorMinuto: 40 }).ritmoPorMinuto).toBe(40);
    expect(criarBalde({ db, tokenFp: FP }).ritmoPorMinuto).toBe(RITMO_PADRAO);
  });
});

describe('cliente com balde (3a.1 + 3a.2)', () => {
  it('cada TENTATIVA consome ficha, não cada chamada lógica', async () => {
    const t = bancoDeTeste();
    try {
      const relogio = relogioFalso(AGORA);
      const b = criarBalde({ db: t.db, tokenFp: FP, ritmoPorMinuto: RITMO_PADRAO, relogio });
      const { buscador } = buscadorDeRoteiro([
        () => resposta('', 500),
        () => resposta('', 500),
        () => resposta({ ok: true }),
      ]);
      const c = criarCliente({ token: TOKEN, base: BASE, buscador, relogio, balde: b });

      await c.get('/team');

      // Três tentativas, três fichas: não contá-las é como o balde deixa de
      // proteger numa sequência de 5xx.
      expect(c.requisicoes()).toBe(3);
      // E sobram 14, não 12: os 3 s de recuo repuseram 4,25 fichas, mas o balde
      // não passa da capacidade (15) — o custo das repetições foi absorvido pela
      // própria espera. É por isso que contar por tentativa não penaliza quem já
      // esperou.
      expect(b.fichas()).toBe(14);
    } finally {
      t.fechar();
    }
  });
});

async function pegarErro(f: () => Promise<unknown>): Promise<Error> {
  try {
    await f();
  } catch (e) {
    return e as Error;
  }
  throw new Error('esperava um erro, e não houve nenhum');
}

/** O irmão síncrono do `pegarErro`: `ritmoConfigurado` não devolve promessa. */
function pegarErroSync(f: () => unknown): Error | undefined {
  try {
    f();
  } catch (e) {
    return e as Error;
  }
  return undefined;
}
