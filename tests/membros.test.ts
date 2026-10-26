import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Buscador, type ClienteClickUp, criarCliente } from '../src/core/clickup/client.ts';
import {
  atualizarCacheDeMembros,
  descreverMembro,
  lerCacheDeMembros,
  membroPorId,
} from '../src/core/clickup/membros.ts';
import { ErroEsperado } from '../src/core/erros.ts';
import { comoTexto, membros } from '../src/mcp/tools/membros.ts';
import { bancoDeTeste } from './ajuda.ts';

const TOKEN = ['pk', '1234567', 'C'.repeat(24)].join('_');

/** Cliente falso: nenhuma rede, e o contador é o que a estimativa de §8.2 confere. */
function clienteFalso(resposta: unknown): ClienteClickUp & { caminhos: string[] } {
  const caminhos: string[] = [];
  return {
    caminhos,
    get: async <T>(caminho: string) => {
      caminhos.push(caminho);
      return resposta as T;
    },
    requisicoes: () => caminhos.length,
  };
}

const workspace = (membros: readonly { id: number; username: string; email?: string }[]) => ({
  teams: [{ id: '90171493163', name: 'BARCA', members: membros.map((user) => ({ user })) }],
});

describe('cliente do ClickUp (1.4, base da 3a.1)', () => {
  function clienteComResposta(
    f: (url: string, init: { method: string; headers: Record<string, string> }) => Response,
  ): { cliente: ClienteClickUp; visto: { url?: string; headers?: Record<string, string> } } {
    const visto: { url?: string; headers?: Record<string, string> } = {};
    const buscador: Buscador = async (url, init) => {
      visto.url = url;
      visto.headers = init.headers;
      return f(url, init);
    };
    return { cliente: criarCliente({ token: TOKEN, base: 'https://exemplo.invalido', buscador }), visto };
  }

  it('manda o token SEM Bearer, que é o que o ClickUp espera', async () => {
    const { cliente, visto } = clienteComResposta(() => new Response('{"teams":[]}', { status: 200 }));
    await cliente.get('/team');

    expect(visto.url).toBe('https://exemplo.invalido/team');
    expect(visto.headers?.['Authorization']).toBe(TOKEN);
    expect(visto.headers?.['Authorization']).not.toContain('Bearer');
  });

  it('conta as requisições', async () => {
    const { cliente } = clienteComResposta(() => new Response('{}', { status: 200 }));
    expect(cliente.requisicoes()).toBe(0);
    await cliente.get('/team');
    await cliente.get('/team');
    expect(cliente.requisicoes()).toBe(2);
  });

  it.each([
    [401, 'recusou o token'],
    [403, 'não tem permissão'],
    [404, 'não achou'],
    [429, 'cortou por ritmo'],
    [500, 'respondeu 500'],
  ])('status %i vira frase que diz o que fazer', async (status, trecho) => {
    const { cliente } = clienteComResposta(() => new Response('', { status }));
    const erro = await pegarErro(() => cliente.get('/team'));
    expect(erro).toBeInstanceOf(ErroEsperado);
    expect((erro as ErroEsperado).frase).toContain(trecho);
  });

  it('corpo que não é JSON não vira stack trace', async () => {
    const { cliente } = clienteComResposta(() => new Response('<html>proxy</html>', { status: 200 }));
    expect((await pegarErro(() => cliente.get('/team'))).message).toContain('não é JSON');
  });

  it('rede caída vira frase', async () => {
    const buscador: Buscador = () => Promise.reject(new Error('ECONNREFUSED'));
    const cliente = criarCliente({ token: TOKEN, buscador });
    expect((await pegarErro(() => cliente.get('/team'))).message).toContain(
      'não foi possível falar com o ClickUp',
    );
  });
});

describe('cache de membros (1.4)', () => {
  let db: DatabaseSync;
  let fechar: () => void;

  beforeEach(() => {
    const t = bancoDeTeste();
    db = t.db;
    fechar = t.fechar;
  });

  afterEach(() => fechar());

  it('carrega o workspace, com uma requisição', async () => {
    const cliente = clienteFalso(
      workspace([
        { id: 1, username: 'Kevin Camargo', email: 'kevin@barca.cc' },
        { id: 2, username: 'Emily Lima' },
      ]),
    );
    const resumo = await atualizarCacheDeMembros(db, cliente, '2026-10-02T12:00:00.000Z');

    expect(cliente.caminhos).toEqual(['/team']);
    expect(resumo.requisicoes).toBe(1);
    expect(resumo).toMatchObject({ presentes: 2, novos: 2, voltaram: 0, convitesPendentes: 0 });
    expect(resumo.workspaces).toEqual([{ id: '90171493163', nome: 'BARCA', membros: 2 }]);
    expect(lerCacheDeMembros(db).map((m) => m.username)).toEqual(['Emily Lima', 'Kevin Camargo']);
    expect(membroPorId(db, 2)?.email).toBeUndefined();
  });

  it('quem sai ganha data e NÃO é apagado (§4.3)', async () => {
    await atualizarCacheDeMembros(
      db,
      clienteFalso(
        workspace([
          { id: 1, username: 'Kevin Camargo' },
          { id: 2, username: 'Emily Lima' },
        ]),
      ),
      '2026-10-02T12:00:00.000Z',
    );
    const resumo = await atualizarCacheDeMembros(
      db,
      clienteFalso(workspace([{ id: 2, username: 'Emily Lima' }])),
      '2026-10-20T12:00:00.000Z',
    );

    expect(resumo.sairam.map((m) => m.id)).toEqual([1]);
    expect(lerCacheDeMembros(db).map((m) => m.id)).toEqual([2]);

    const kevin = membroPorId(db, 1);
    expect(kevin?.username).toBe('Kevin Camargo');
    expect(kevin?.ausenteDesde).toBe('2026-10-20T12:00:00.000Z');
    // A frase que o §4.3 pede que seja dizível — com o ano, que o exemplo do
    // escopo omite: "visto por último em 02/10" é ambíguo num cadastro que vai
    // durar mais de um ano.
    expect(descreverMembro(kevin!)).toBe('o id 1 era Kevin Camargo, visto por último em 02/10/2026');
  });

  it('quem volta deixa de estar ausente, e o nome novo entra', async () => {
    await atualizarCacheDeMembros(
      db,
      clienteFalso(workspace([{ id: 1, username: 'Kevin' }])),
      '2026-10-02T12:00:00.000Z',
    );
    await atualizarCacheDeMembros(db, clienteFalso(workspace([])), '2026-10-10T12:00:00.000Z');

    const resumo = await atualizarCacheDeMembros(
      db,
      clienteFalso(workspace([{ id: 1, username: 'Kevin Camargo' }])),
      '2026-10-25T12:00:00.000Z',
    );

    expect(resumo).toMatchObject({ presentes: 1, novos: 0, voltaram: 1 });
    expect(membroPorId(db, 1)).toMatchObject({ username: 'Kevin Camargo', ausenteDesde: undefined });
  });

  it('marcar ausente duas vezes não muda a data da primeira', async () => {
    await atualizarCacheDeMembros(
      db,
      clienteFalso(workspace([{ id: 1, username: 'Kevin' }])),
      '2026-10-02T12:00:00.000Z',
    );
    await atualizarCacheDeMembros(db, clienteFalso(workspace([])), '2026-10-10T12:00:00.000Z');
    const segunda = await atualizarCacheDeMembros(
      db,
      clienteFalso(workspace([])),
      '2026-10-25T12:00:00.000Z',
    );

    expect(segunda.sairam).toEqual([]);
    expect(membroPorId(db, 1)?.ausenteDesde).toBe('2026-10-10T12:00:00.000Z');
  });

  it('token que alcança menos workspaces não marca meio cadastro como ausente', async () => {
    await atualizarCacheDeMembros(
      db,
      clienteFalso(workspace([{ id: 1, username: 'Kevin' }])),
      '2026-10-02T12:00:00.000Z',
    );

    const outroWorkspace = {
      teams: [{ id: '99999999', name: 'Outro', members: [{ user: { id: 9, username: 'Alguém' } }] }],
    };
    const resumo = await atualizarCacheDeMembros(
      db,
      clienteFalso(outroWorkspace),
      '2026-10-20T12:00:00.000Z',
    );

    expect(resumo.sairam).toEqual([]);
    expect(membroPorId(db, 1)?.ausenteDesde).toBeUndefined();
  });

  it('convite pendente (sem username) fica fora do cache', async () => {
    const resposta = {
      teams: [
        {
          id: '1',
          name: 'BARCA',
          members: [{ user: { id: 1, username: 'Kevin' } }, { user: { id: 2, email: 'convidado@x.cc' } }],
        },
      ],
    };
    const resumo = await atualizarCacheDeMembros(db, clienteFalso(resposta), '2026-10-02T12:00:00.000Z');

    expect(resumo.presentes).toBe(1);
    expect(resumo.convitesPendentes).toBe(1);
    expect(membroPorId(db, 2)).toBeUndefined();
  });

  it('resposta sem workspace nenhum é recusada com frase', async () => {
    const erro = await pegarErro(() => atualizarCacheDeMembros(db, clienteFalso({ teams: [] })));
    expect((erro as ErroEsperado).frase).toContain('sem nenhum workspace');
  });
});

describe('ferramenta membros (1.4)', () => {
  let db: DatabaseSync;
  let fechar: () => void;

  beforeEach(async () => {
    const t = bancoDeTeste();
    db = t.db;
    fechar = t.fechar;
    await atualizarCacheDeMembros(
      db,
      clienteFalso(
        workspace([
          { id: 1, username: 'Matheus Isidoro', email: 'isidoro@barca.cc' },
          { id: 2, username: 'Caue Demarchi' },
          { id: 3, username: 'Gabriela de Moraes Leal' },
        ]),
      ),
      '2026-10-02T12:00:00.000Z',
    );
  });

  afterEach(() => fechar());

  it('responde do cache, sem tocar a API', async () => {
    const cliente = clienteFalso(workspace([]));
    const saida = await membros({ db, cliente });

    expect(cliente.requisicoes()).toBe(0);
    expect(saida.atualizado).toBe(false);
    expect(saida.total).toBe(3);
    expect(comoTexto(saida)).toContain('1  Matheus Isidoro <isidoro@barca.cc>');
  });

  it('procurar ignora acento e maiúscula', async () => {
    expect((await membros({ db, procurar: 'CAUE' })).membros.map((m) => m.id)).toEqual([2]);
    expect((await membros({ db, procurar: 'moraes' })).membros.map((m) => m.id)).toEqual([3]);
    expect((await membros({ db, procurar: 'isidoro@' })).membros.map((m) => m.id)).toEqual([1]);
  });

  it('atualizar: true relê e conta a mudança', async () => {
    const cliente = clienteFalso(workspace([{ id: 1, username: 'Matheus Isidoro' }]));
    const saida = await membros({ db, cliente, atualizar: true, quando: '2026-10-26T12:00:00.000Z' });

    expect(saida.atualizado).toBe(true);
    expect(saida.total).toBe(1);
    expect(saida.atualizacao?.requisicoes).toBe(1);
    expect(saida.atualizacao?.sairam).toHaveLength(2);
    expect(comoTexto(saida)).toContain('saiu: o id 2 era Caue Demarchi, visto por último em 02/10');
  });

  it('quem saiu só aparece quando se pede', async () => {
    const cliente = clienteFalso(workspace([{ id: 1, username: 'Matheus Isidoro' }]));
    await membros({ db, cliente, atualizar: true, quando: '2026-10-26T12:00:00.000Z' });

    expect((await membros({ db })).total).toBe(1);
    const comAusentes = await membros({ db, incluirAusentes: true });
    expect(comAusentes.total).toBe(3);
    expect(comoTexto(comAusentes)).toContain('ausente desde 2026-10-26');
  });

  it('convite pendente é DITO no texto, não descartado em silêncio', async () => {
    const resposta = {
      teams: [
        {
          id: '90171493163',
          name: 'BARCA',
          members: [
            { user: { id: 1, username: 'Matheus Isidoro' } },
            { user: { id: 90, email: 'convidado@barca.cc' } },
          ],
        },
      ],
    };
    const saida = await membros({
      db,
      cliente: clienteFalso(resposta),
      atualizar: true,
      quando: '2026-10-26T12:00:00.000Z',
    });

    expect(saida.atualizacao?.convites_pendentes).toBe(1);
    expect(comoTexto(saida)).toContain('1 convite(s) pendente(s) ficaram fora');
  });

  it('atualizar sem token diz onde pôr o token', async () => {
    const erro = await pegarErro(() => membros({ db, atualizar: true }));
    expect((erro as ErroEsperado).frase).toContain('CLICKUP_TOKEN');
  });

  it('cache vazio avisa como carregar, em vez de responder lista vazia e nada mais', async () => {
    const outro = bancoDeTeste();
    try {
      const saida = await membros({ db: outro.db });
      expect(saida.total).toBe(0);
      expect(saida.aviso).toContain('atualizar: true');
    } finally {
      outro.fechar();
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
