import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { atualizarCacheDeMembros } from '../src/core/clickup/membros.ts';
import { ErroDeValidacao, ErroEsperado } from '../src/core/erros.ts';
import { lerSelos } from '../src/core/selos/arquivo.ts';
import {
  adicionarTarefaAoSelo,
  atribuirPessoa,
  desatribuirPessoa,
  type MembroDoCache,
  removerTarefaDoSelo,
} from '../src/core/selos/deltas.ts';
import { CAMINHO_RELATIVO_DO_CADASTRO, gitDosSelos } from '../src/core/selos/git.ts';
import {
  deltas,
  lerSeloCompleto,
  listarSelos,
  textoDeLer,
  textoDeListar,
  textoDoDelta,
} from '../src/mcp/tools/selos.ts';
import { ambienteDeTeste, bancoDeTeste } from './ajuda.ts';

const MEMBROS: readonly MembroDoCache[] = [
  { id: 1, username: 'Kevin Camargo', email: 'kevin@barca.cc' },
  { id: 2, username: 'Gabriela de Moraes Leal', email: 'gabriela@barca.cc' },
  { id: 3, username: 'Ana Paula', email: 'ana.paula@barca.cc' },
  { id: 4, username: 'Ana Clara', email: 'ana.clara@barca.cc' },
  {
    id: 9,
    username: 'Quem Saiu',
    email: 'saiu@barca.cc',
    ausenteDesde: '2026-10-20T12:00:00.000Z',
    vistoEm: '2026-10-02T12:00:00.000Z',
  },
];

const CADASTRO = `# comentário de uso
logos:
  nome: Logos
  space_padrao: '90177957205'
  grade:
    Copy:
      - { id: 1, nome: Kevin Camargo, rotulo: Kevin }
      # o Gabriel entrou aqui em outubro
      - { id: 2, nome: Gabriela de Moraes Leal, rotulo: Gabriela Leal }
    Design: []
    Edicao:
      - { id: 9, nome: Quem Saiu }
teste:
  nome: Teste
  grade:
    Copy: []
`;

describe('os quatro deltas (1.6)', () => {
  let raiz: string;
  let caminho: string;

  const git = (...args: readonly string[]) =>
    execFileSync('git', ['-C', raiz, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

  beforeEach(() => {
    raiz = mkdtempSync(join(tmpdir(), 'clickup-mcp-delta-'));
    execFileSync('git', ['init', '-b', 'master', raiz], { stdio: 'ignore' });
    git('config', 'user.name', 'Teste');
    git('config', 'user.email', 'teste@exemplo.invalido');
    mkdirSync(join(raiz, 'selos'));
    caminho = join(raiz, CAMINHO_RELATIVO_DO_CADASTRO);
    writeFileSync(caminho, CADASTRO, 'utf8');
    git('add', '.');
    git('commit', '--quiet', '-m', 'seed');
  });

  afterEach(() => rmSync(raiz, { recursive: true, force: true }));

  const amb = () => ambienteDeTeste({ raiz });
  const comum = () => ({ ambiente: amb(), git: gitDosSelos(amb()) });
  const comMembros = () => ({ ...comum(), membros: MEMBROS });
  const commits = () => Number(git('rev-list', '--count', 'HEAD').trim());
  const assunto = () => git('log', '-1', '--format=%s').trim();

  describe('adicionar_tarefa_ao_selo', () => {
    it('a linha nasce vazia, em um commit', () => {
      const r = adicionarTarefaAoSelo({ ...comum(), selo: 'logos', linha: 'Roteiro' });

      expect(r.mudou).toBe(true);
      expect(commits()).toBe(2);
      expect(assunto()).toBe('selo(logos): + linha Roteiro');
      expect(lerSelos(amb())['logos']?.grade['Roteiro']).toEqual([]);
      expect(readFileSync(caminho, 'utf8')).toContain('Roteiro: []');
    });

    it('linha que já existe não é erro: nada muda, nada commita', () => {
      const r = adicionarTarefaAoSelo({ ...comum(), selo: 'logos', linha: 'copy' });

      expect(r.mudou).toBe(false);
      expect(r.commit).toBeUndefined();
      expect(r.detalhe).toContain('já existe');
      expect(commits()).toBe(1);
    });

    it('linha com menos de 3 caracteres é recusada, e nada chega ao disco', () => {
      const antes = readFileSync(caminho, 'utf8');
      let erro: Error | undefined;
      try {
        adicionarTarefaAoSelo({ ...comum(), selo: 'logos', linha: 'A' });
      } catch (e) {
        erro = e as Error;
      }

      expect(erro).toBeInstanceOf(ErroDeValidacao);
      expect(erro?.message).toContain('todas as tarefas do template');
      expect(readFileSync(caminho, 'utf8')).toBe(antes);
      expect(commits()).toBe(1);
    });
  });

  describe('remover_tarefa_do_selo', () => {
    it('a linha sai, e a mensagem diz quantas pessoas foram com ela', () => {
      const r = removerTarefaDoSelo({ ...comum(), selo: 'logos', linha: 'Copy' });

      expect(r.mudou).toBe(true);
      expect(assunto()).toBe('selo(logos): - linha Copy (2 pessoa(s) saíram com ela)');
      expect(lerSelos(amb())['logos']?.grade['Copy']).toBeUndefined();
    });

    it('linha que não existe não é erro: diz as que existem', () => {
      const r = removerTarefaDoSelo({ ...comum(), selo: 'logos', linha: 'Postagem' });

      expect(r.mudou).toBe(false);
      expect(r.detalhe).toContain('Copy, Design, Edicao');
      expect(commits()).toBe(1);
    });
  });

  describe('atribuir_pessoa', () => {
    it('resolve nome parcial e grava o rótulo digitado (▲1)', () => {
      const r = atribuirPessoa({ ...comMembros(), selo: 'logos', linha: 'Design', pessoa: 'Gabriela Leal' });

      expect(r.mudou).toBe(true);
      expect(assunto()).toBe('selo(logos): + Gabriela Leal em Design');
      expect(lerSelos(amb())['logos']?.grade['Design']).toEqual([
        { id: 2, nome: 'Gabriela de Moraes Leal', rotulo: 'Gabriela Leal' },
      ]);
      // Célula que estava vazia vira bloco com uma pessoa por linha.
      expect(readFileSync(caminho, 'utf8')).toContain(
        '      - { id: 2, nome: Gabriela de Moraes Leal, rotulo: Gabriela Leal }',
      );
    });

    it('aceita id, e aí não há rótulo a guardar', () => {
      const r = atribuirPessoa({ ...comMembros(), selo: 'teste', linha: 'Copy', pessoa: '1' });

      // Guardar `rotulo: '1'` seria inventar um texto de origem que ninguém
      // digitou, e a projeção `id → rotulo` do ▲1 devolveria um número.
      expect(lerSelos(amb())['teste']?.grade['Copy']).toEqual([{ id: 1, nome: 'Kevin Camargo' }]);
      // E a mensagem do commit usa o nome, não o id: é ela que o `git log` mostra.
      expect(r.mensagem).toBe('selo(teste): + Kevin Camargo em Copy');
    });

    it('acrescentar na célula PRESERVA o comentário pendurado em outra pessoa', () => {
      atribuirPessoa({ ...comMembros(), selo: 'logos', linha: 'Copy', pessoa: 'Ana Clara' });

      const texto = readFileSync(caminho, 'utf8');
      expect(texto).toContain('      # o Gabriel entrou aqui em outubro');
      expect(texto).toContain('      - { id: 4, nome: Ana Clara }');
      expect(lerSelos(amb())['logos']?.grade['Copy']).toHaveLength(3);
    });

    it('quem já está na célula: nada muda, nada commita', () => {
      const r = atribuirPessoa({ ...comMembros(), selo: 'logos', linha: 'Copy', pessoa: 'Kevin Camargo' });

      expect(r.mudou).toBe(false);
      expect(r.detalhe).toContain('já está');
      expect(commits()).toBe(1);
    });

    it('nome ambíguo falha NA HORA, dizendo as opções (§4.2)', () => {
      const erro = pegarErro(() =>
        atribuirPessoa({ ...comMembros(), selo: 'logos', linha: 'Design', pessoa: 'Ana' }),
      );
      expect(erro.message).toContain("'Ana': ambíguo (Ana Paula, Ana Clara)");
      expect(commits()).toBe(1);
    });

    it('recusa quem não está mais no workspace, com a data', () => {
      const erro = pegarErro(() =>
        atribuirPessoa({ ...comMembros(), selo: 'logos', linha: 'Design', pessoa: 'Quem Saiu' }),
      );
      expect((erro as ErroEsperado).frase).toContain(
        'não está mais no workspace — visto por último em 2026-10-02',
      );
      expect((erro as ErroEsperado).frase).toContain('ignora a atribuição em silêncio');
    });

    it('recusa id que não está no cache', () => {
      const erro = pegarErro(() =>
        atribuirPessoa({ ...comMembros(), selo: 'logos', linha: 'Design', pessoa: '777' }),
      );
      expect((erro as ErroEsperado).frase).toContain('não está no cache de membros');
    });

    it('recusa linha que não existe, listando as linhas (a armadilha do "contém")', () => {
      const erro = pegarErro(() =>
        atribuirPessoa({ ...comMembros(), selo: 'logos', linha: 'Copyx', pessoa: 'Kevin Camargo' }),
      );
      expect((erro as ErroEsperado).frase).toContain("não tem a linha 'Copyx'");
      expect((erro as ErroEsperado).frase).toContain('adicionar_tarefa_ao_selo');
    });
  });

  describe('desatribuir_pessoa', () => {
    it('acha pela ROTULO guardado, não só pelo nome de hoje', () => {
      const r = desatribuirPessoa({ ...comMembros(), selo: 'logos', linha: 'Copy', pessoa: 'Gabriela Leal' });

      expect(r.mudou).toBe(true);
      expect(assunto()).toBe('selo(logos): - Gabriela Leal de Copy');
      expect(lerSelos(amb())['logos']?.grade['Copy']).toEqual([
        { id: 1, nome: 'Kevin Camargo', rotulo: 'Kevin' },
      ]);
    });

    it('funciona para quem já saiu do workspace — é o caso mais comum', () => {
      const r = desatribuirPessoa({ ...comMembros(), selo: 'logos', linha: 'Edicao', pessoa: 'Quem Saiu' });

      expect(r.mudou).toBe(true);
      // A célula fica vazia, e a LINHA fica (§4.3).
      expect(lerSelos(amb())['logos']?.grade['Edicao']).toEqual([]);
      expect(readFileSync(caminho, 'utf8')).toContain('Edicao: []');
    });

    it('quem não está na célula: nada muda, e diz quem está', () => {
      const r = desatribuirPessoa({ ...comMembros(), selo: 'logos', linha: 'Copy', pessoa: 'Ana Clara' });

      expect(r.mudou).toBe(false);
      expect(r.detalhe).toContain('Kevin Camargo (id 1), Gabriela de Moraes Leal (id 2)');
      expect(commits()).toBe(1);
    });

    it('célula vazia diz "(ninguém)" em vez de lista vazia', () => {
      const r = desatribuirPessoa({
        ...comMembros(),
        selo: 'logos',
        linha: 'Design',
        pessoa: 'Kevin Camargo',
      });
      expect(r.detalhe).toContain('(ninguém)');
    });
  });

  describe('as ferramentas (texto é o contrato, §3.4)', () => {
    let db: DatabaseSync;
    let fechar: () => void;

    beforeEach(async () => {
      const t = bancoDeTeste();
      db = t.db;
      fechar = t.fechar;
      await atualizarCacheDeMembros(
        db,
        {
          get: async () => ({
            teams: [
              {
                id: '1',
                name: 'BARCA',
                members: MEMBROS.filter((m) => !m.ausenteDesde).map((user) => ({ user })),
              },
            ],
          }),
          requisicoes: () => 1,
        } as never,
        '2026-10-26T12:00:00.000Z',
      );
    });

    afterEach(() => fechar());

    it('o delta devolve a célula DEPOIS da mudança, e lembra do push', () => {
      const s = deltas.atribuir(
        { ambiente: amb(), db, git: gitDosSelos(amb()) },
        'logos',
        'Design',
        'Ana Clara',
      );
      const texto = textoDoDelta(s);

      expect(s.celula).toEqual(['Ana Clara (id 4)']);
      expect(texto).toContain('logos/Design agora: Ana Clara (id 4)');
      expect(texto).toContain('O `git push` é seu');
    });

    it('listar_selos conta linhas e pessoas, e DIZ as linhas sem ninguém', () => {
      const s = listarSelos(amb());
      expect(s.selos.map((x) => x.selo)).toEqual(['logos', 'teste']);
      expect(s.selos[0]).toMatchObject({ nome: 'Logos', linhas: 3, pessoas: 3, linhas_vazias: ['Design'] });
      expect(textoDeListar(s)).toContain('sem ninguém: Design');
      // Plural certo: o texto é lido por gente e por modelo (§3.4). O selo
      // `teste` da fixture tem uma linha só, e ninguém nela.
      expect(textoDeListar(s)).toContain('1 linha, 0 pessoas,');
      expect(textoDeListar(s)).toContain('3 linhas, 3 pessoas,');
    });

    it('ler_selo mostra o rótulo ao lado do nome de hoje e avisa do "contém"', () => {
      const texto = textoDeLer(lerSeloCompleto(amb(), 'LOGOS'));
      expect(texto).toContain('Gabriela de Moraes Leal (Gabriela Leal)');
      expect(texto).toContain('(ninguém)');
      expect(texto).toContain('Copy Combo');
    });
  });
});

function pegarErro(f: () => unknown): Error {
  try {
    f();
  } catch (e) {
    return e as Error;
  }
  throw new Error('esperava um erro, e não houve nenhum');
}
