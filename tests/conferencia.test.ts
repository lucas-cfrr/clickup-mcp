import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { atualizarCacheDeMembros } from '../src/core/clickup/membros.ts';
import { ErroEsperado } from '../src/core/erros.ts';
import { conferirSelos, fraseDoGit } from '../src/core/selos/conferencia.ts';
import type { MembroDoCache } from '../src/core/selos/deltas.ts';
import { CAMINHO_RELATIVO_DO_CADASTRO, gitDosSelos } from '../src/core/selos/git.ts';
import { comoTexto, conferir } from '../src/mcp/tools/conferir_selos.ts';
import { ambienteDeTeste, bancoDeTeste } from './ajuda.ts';

const CADASTRO = `logos:
  nome: Logos
  grade:
    Copy:
      - { id: 1, nome: Kevin Camargo, rotulo: Kevin }
      - { id: 9, nome: Quem Saiu }
    Design:
      - { id: 2, nome: Gabriela Leal }
    Edicao: []
teste:
  nome: Teste
  grade:
    Copy:
      - { id: 777, nome: Fantasma }
`;

/** Kevin está; a 2 mudou de nome; a 9 saiu; a 777 nunca esteve neste cache. */
const MEMBROS: readonly MembroDoCache[] = [
  { id: 1, username: 'Kevin Camargo' },
  { id: 2, username: 'Gabriela de Moraes Leal' },
  {
    id: 9,
    username: 'Quem Saiu',
    ausenteDesde: '2026-10-20T12:00:00.000Z',
    vistoEm: '2026-10-02T12:00:00.000Z',
  },
];

describe('conferir_selos (1.7)', () => {
  let raiz: string;
  let remoto: string;
  let caminho: string;

  const amb = () => ambienteDeTeste({ raiz });

  const git = (dir: string, ...args: readonly string[]) =>
    execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

  beforeEach(() => {
    const base = mkdtempSync(join(tmpdir(), 'clickup-mcp-conf-'));
    raiz = join(base, 'repo');
    remoto = join(base, 'remoto.git');
    execFileSync('git', ['init', '--bare', '-b', 'master', remoto], { stdio: 'ignore' });
    execFileSync('git', ['init', '-b', 'master', raiz], { stdio: 'ignore' });
    git(raiz, 'config', 'user.name', 'Teste');
    git(raiz, 'config', 'user.email', 'teste@exemplo.invalido');
    mkdirSync(join(raiz, 'selos'));
    caminho = join(raiz, CAMINHO_RELATIVO_DO_CADASTRO);
    writeFileSync(caminho, CADASTRO, 'utf8');
    git(raiz, 'add', '.');
    git(raiz, 'commit', '--quiet', '-m', 'seed');
    git(raiz, 'remote', 'add', 'origin', remoto);
    git(raiz, 'push', '--quiet', '-u', 'origin', 'master');
  });

  afterEach(() => rmSync(join(raiz, '..'), { recursive: true, force: true }));

  const conferir1 = (selo?: string) =>
    conferirSelos({ ambiente: amb(), membros: MEMBROS, git: gitDosSelos(amb()), ...(selo ? { selo } : {}) });

  it('cada pessoa cai na lista CERTA, e em só uma', () => {
    const c = conferir1();

    // Quem saiu e quem nunca esteve: desaparecidos, não "nome mudado".
    expect(c.desaparecidos.map((d) => d.pessoa.id).sort((a, b) => a - b)).toEqual([9, 777]);
    expect(c.desaparecidos.find((d) => d.pessoa.id === 9)).toMatchObject({
      selo: 'logos',
      linha: 'Copy',
      ausenteDesde: '2026-10-20T12:00:00.000Z',
      vistoEm: '2026-10-02T12:00:00.000Z',
    });
    // Fora do cache de jeito nenhum: sem data, e é diferente de "saiu".
    expect(c.desaparecidos.find((d) => d.pessoa.id === 777)).toMatchObject({
      selo: 'teste',
      ausenteDesde: undefined,
      vistoEm: undefined,
    });

    // Nome mudado é só de quem ESTÁ no workspace.
    expect(c.nomesMudados).toHaveLength(1);
    expect(c.nomesMudados[0]).toMatchObject({
      selo: 'logos',
      linha: 'Design',
      nomeNoClickUp: 'Gabriela de Moraes Leal',
    });
    expect(c.nomesMudados[0]?.pessoa.nome).toBe('Gabriela Leal');

    expect(c.linhasVazias).toEqual([{ selo: 'logos', linha: 'Edicao' }]);
    expect(c.pessoasConferidas).toBe(4);
  });

  it('quem está e com o nome igual não aparece em lista nenhuma', () => {
    const c = conferir1();
    const kevin = (x: { pessoa: { id: number } }) => x.pessoa.id === 1;
    expect(c.desaparecidos.some(kevin)).toBe(false);
    expect(c.nomesMudados.some(kevin)).toBe(false);
  });

  it('confere um selo só quando se pede', () => {
    const c = conferir1('teste');
    expect(c.pessoasConferidas).toBe(1);
    expect(c.desaparecidos.map((d) => d.pessoa.id)).toEqual([777]);
  });

  /**
   * O selo era comparado com a chave do arquivo, **exata** — enquanto `ler_selo`,
   * `planejar` e os quatro deltas todos acham o selo sem diferenciar acento e
   * maiúscula. `conferir_selos(selo: 'Logos')`, a mesma grafia que o `planejar`
   * aceita, conferia ZERO pessoa e respondia `em_ordem: true`: um "está tudo
   * certo" falso, na única ferramenta que existe para avisar de deriva.
   */
  it('o selo é achado por slug, por nome e sem diferenciar maiúscula', () => {
    for (const pedido of ['teste', 'Teste', 'TESTE']) {
      const c = conferir1(pedido);
      expect(c.pessoasConferidas, pedido).toBe(1);
      expect(
        c.desaparecidos.map((d) => d.pessoa.id),
        pedido,
      ).toEqual([777]);
    }

    // Pelo `nome` do cadastro, que é o que o template recebe em {{selo}}.
    const porNome = conferir1('Logos');
    expect(porNome.pessoasConferidas).toBe(3);
    expect(porNome.linhasVazias).toEqual([{ selo: 'logos', linha: 'Edicao' }]);
  });

  it('selo que não existe RECUSA, em vez de devolver relatório vazio', () => {
    let erro: Error | undefined;
    try {
      conferir1('nao-existe');
    } catch (e) {
      erro = e as Error;
    }
    // Relatório vazio pareceria cadastro limpo — o oposto do que se perguntou.
    expect(erro).toBeInstanceOf(ErroEsperado);
    expect((erro as ErroEsperado).frase).toContain("não existe selo 'nao-existe'");
    expect((erro as ErroEsperado).frase).toContain('logos, teste');
    expect((erro as ErroEsperado).frase).toContain('Logos, Teste');
  });

  it('cache vazio é RECUSA, não um cadastro inteiro reportado como morto', () => {
    let erro: Error | undefined;
    try {
      conferirSelos({ ambiente: amb(), membros: [], git: gitDosSelos(amb()) });
    } catch (e) {
      erro = e as Error;
    }
    expect(erro).toBeInstanceOf(ErroEsperado);
    expect((erro as ErroEsperado).frase).toContain('pareceria ter desaparecido');
    expect((erro as ErroEsperado).frase).toContain('atualizar: true');
  });

  describe('o aviso de git (§4.1)', () => {
    it('cadastro limpo e em dia não gera aviso', () => {
      expect(fraseDoGit(conferir1().git)).toBeUndefined();
    });

    it('cadastro sujo avisa que os deltas vão recusar', () => {
      writeFileSync(caminho, `${CADASTRO}# editado à mão\n`, 'utf8');
      expect(fraseDoGit(conferir1().git)).toContain('os deltas recusam');
    });

    it('commit local não enviado avisa que a grade não é a mesma para todos', () => {
      writeFileSync(caminho, `${CADASTRO}# mais uma linha\n`, 'utf8');
      git(raiz, 'commit', '--quiet', '-am', 'selo(logos): nada');
      const frase = fraseDoGit(conferir1().git);
      expect(frase).toContain('1 commit(s) local(is)');
      expect(frase).toContain('git push');
    });

    it('atrás do remoto só depois de uma busca, e a frase diz a data dela (▲5)', () => {
      const outro = join(raiz, '..', 'outro');
      execFileSync('git', ['clone', '--quiet', remoto, outro], { stdio: 'ignore' });
      git(outro, 'config', 'user.name', 'Outra');
      git(outro, 'config', 'user.email', 'outra@exemplo.invalido');
      writeFileSync(join(outro, CAMINHO_RELATIVO_DO_CADASTRO), `${CADASTRO}# do outro clone\n`, 'utf8');
      git(outro, 'commit', '--quiet', '-am', 'selo: do outro');
      git(outro, 'push', '--quiet');

      // Sem `fetch`, a leitura não sabe — e isso é a decisão, não a limitação.
      expect(fraseDoGit(conferir1().git)).toBeUndefined();

      git(raiz, 'fetch', '--quiet');
      const frase = fraseDoGit(conferir1().git);
      expect(frase).toContain('o remoto tem 1 commit(s)');
      expect(frase).toContain('git pull');
      expect(frase).toMatch(/pela busca de \d{4}-\d{2}-\d{2}/);
    });
  });

  describe('a ferramenta (texto é o contrato, §3.4)', () => {
    it('cada lista vem com a ação dela, e linha vazia não soa alarme', async () => {
      const t = bancoDeTeste();
      try {
        const teams = (ms: readonly { id: number; username: string }[]) => ({
          teams: [{ id: '1', name: 'BARCA', members: ms.map((user) => ({ user })) }],
        });
        const cliente = (r: unknown) => ({ get: async () => r, requisicoes: () => 1 }) as never;

        await atualizarCacheDeMembros(
          t.db,
          cliente(
            teams([
              { id: 1, username: 'Kevin Camargo' },
              { id: 2, username: 'Gabriela Leal' },
              { id: 9, username: 'Quem Saiu' },
            ]),
          ),
          '2026-10-02T12:00:00.000Z',
        );
        // A 9 sai do workspace, e a 2 muda de nome.
        await atualizarCacheDeMembros(
          t.db,
          cliente(
            teams([
              { id: 1, username: 'Kevin Camargo' },
              { id: 2, username: 'Gabriela de Moraes Leal' },
            ]),
          ),
          '2026-10-20T12:00:00.000Z',
        );

        const s = conferir({ ambiente: amb(), db: t.db, git: gitDosSelos(amb()) });
        const texto = comoTexto(s);

        expect(s.em_ordem).toBe(false);
        expect(texto).toContain('o id 9 era Quem Saiu, visto por último em 02/10/2026');
        expect(texto).toContain('o id 777 era Fantasma, nunca esteve no cache deste clone');
        expect(texto).toContain('desatribuir_pessoa');
        expect(texto).toContain("id 2 está como 'Gabriela Leal', hoje é 'Gabriela de Moraes Leal'");
        expect(texto).toContain('Linhas sem ninguém (1): logos/Edicao');
        expect(texto).toContain('pode ser intencional');
      } finally {
        t.fechar();
      }
    });

    it('linha vazia sozinha NÃO deixa o cadastro fora de ordem', async () => {
      const t = bancoDeTeste();
      try {
        writeFileSync(caminho, 'logos:\n  nome: Logos\n  grade:\n    Copy: []\n', 'utf8');
        git(raiz, 'commit', '--quiet', '-am', 'só uma linha vazia');
        git(raiz, 'push', '--quiet');
        await atualizarCacheDeMembros(
          t.db,
          {
            get: async () => ({
              teams: [{ id: '1', name: 'BARCA', members: [{ user: { id: 1, username: 'Kevin' } }] }],
            }),
            requisicoes: () => 1,
          } as never,
          '2026-10-02T12:00:00.000Z',
        );

        const s = conferir({ ambiente: amb(), db: t.db, git: gitDosSelos(amb()) });
        expect(s.em_ordem).toBe(true);
        expect(s.linhas_vazias).toHaveLength(1);
        expect(comoTexto(s)).toContain('Cadastro em ordem');
      } finally {
        t.fechar();
      }
    });
  });
});
