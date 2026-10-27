import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ambienteDeTeste } from './ajuda.ts';
import { ErroEsperado } from '../src/core/erros.ts';
import { editarSeloComCommit } from '../src/core/selos/arquivo.ts';
import { CAMINHO_RELATIVO_DO_CADASTRO, gitDosSelos } from '../src/core/selos/git.ts';

// Repositório temporário DE VERDADE, não mock (▲5 do plano): o que se quer provar
// aqui é o comportamento do git — que o delta commita um arquivo só, que não dá
// push, e que a leitura não busca na rede. Um mock provaria o mock.

const CADASTRO = `# comentário de uso
logos:
  nome: Logos
  grade:
    Copy: []
    Design: []
`;

describe('cadastro de selo: git (1.3)', () => {
  let raiz: string;
  let remoto: string;
  let caminho: string;

  const amb = () => ambienteDeTeste({ raiz });

  function git(dir: string, ...args: readonly string[]): string {
    return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  }

  beforeEach(() => {
    const base = mkdtempSync(join(tmpdir(), 'clickup-mcp-git-'));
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
    git(raiz, 'commit', '--quiet', '-m', 'cadastro inicial');
    git(raiz, 'remote', 'add', 'origin', remoto);
    git(raiz, 'push', '--quiet', '-u', 'origin', 'master');
  });

  afterEach(() => rmSync(join(raiz, '..'), { recursive: true, force: true }));

  const delta = () =>
    editarSeloComCommit({
      ambiente: amb(),
      git: gitDosSelos(amb()),
      mensagem: 'selo(logos): + Kevin em Design',
      mutacao: (doc) => {
        doc.addIn(['logos', 'grade', 'Design'], { id: 234567, nome: 'Kevin Camargo', rotulo: 'Kevin' });
        return true;
      },
    });

  it('estaSujo vê a edição à mão, e só a do cadastro', () => {
    const g = gitDosSelos(amb());
    expect(g.estaSujo()).toBe(false);

    writeFileSync(join(raiz, 'outro.txt'), 'nada a ver', 'utf8');
    expect(g.estaSujo()).toBe(false);

    writeFileSync(caminho, `${CADASTRO}# editado à mão\n`, 'utf8');
    expect(g.estaSujo()).toBe(true);
  });

  it('delta com o cadastro sujo RECUSA, e não escreve', () => {
    writeFileSync(caminho, `${CADASTRO}# editado à mão\n`, 'utf8');
    const antes = readFileSync(caminho, 'utf8');

    let erro: Error | undefined;
    try {
      delta();
    } catch (e) {
      erro = e as Error;
    }

    expect(erro).toBeInstanceOf(ErroEsperado);
    expect((erro as ErroEsperado).frase).toContain('modificado e não commitado');
    expect(readFileSync(caminho, 'utf8')).toBe(antes);
    expect(git(raiz, 'rev-list', '--count', 'HEAD').trim()).toBe('1');
  });

  it('delta limpo gera UM commit, com a mensagem gerada, e NÃO dá push', () => {
    const r = delta();

    expect(r.mudou).toBe(true);
    expect(r.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(git(raiz, 'rev-list', '--count', 'HEAD').trim()).toBe('2');
    expect(git(raiz, 'log', '-1', '--format=%s').trim()).toBe('selo(logos): + Kevin em Design');
    expect(readFileSync(caminho, 'utf8')).toContain('Kevin Camargo');
    // O comentário de uso sobreviveu ao delta commitado.
    expect(git(raiz, 'show', 'HEAD:selos/selos.yaml')).toContain('# comentário de uso');

    // A prova de que não houve push: o remoto continua no primeiro commit, e o
    // clone está UM commit à frente. `push` é do humano (§4.4).
    expect(git(remoto, 'rev-list', '--count', 'master').trim()).toBe('1');
    expect(gitDosSelos(amb()).atrasDoRemoto().aFrente).toBe(1);
  });

  it('o commit do delta leva só o cadastro, mesmo com outra coisa no índice', () => {
    writeFileSync(join(raiz, 'codigo.ts'), 'export const x = 1;\n', 'utf8');
    git(raiz, 'add', 'codigo.ts');

    delta();

    expect(git(raiz, 'show', '--name-only', '--format=', 'HEAD').trim()).toBe('selos/selos.yaml');
    expect(git(raiz, 'status', '--porcelain').trim()).toContain('codigo.ts');
  });

  it('mutação sem mudança não commita', () => {
    const r = editarSeloComCommit({
      ambiente: amb(),
      git: gitDosSelos(amb()),
      mensagem: 'selo(logos): + Kevin em Design',
      mutacao: () => false,
    });

    expect(r).toEqual({ mudou: false, commit: undefined });
    expect(git(raiz, 'rev-list', '--count', 'HEAD').trim()).toBe('1');
  });

  it('atrasDoRemoto NÃO busca na rede: só sabe o que a última busca trouxe (▲5)', () => {
    // Outra pessoa empurra. Sem `fetch`, este clone não tem como saber — e isso é
    // a decisão, não a limitação: `fetch` no caminho de leitura é rede silenciosa
    // que pode pedir credencial em `stdin`, e `stdin` é o canal JSON-RPC.
    const outro = join(raiz, '..', 'outro');
    execFileSync('git', ['clone', '--quiet', remoto, outro], { stdio: 'ignore' });
    git(outro, 'config', 'user.name', 'Outra Pessoa');
    git(outro, 'config', 'user.email', 'outra@exemplo.invalido');
    writeFileSync(
      join(outro, CAMINHO_RELATIVO_DO_CADASTRO),
      `${CADASTRO}timeless:\n  nome: Timeless\n  grade: {}\n`,
      'utf8',
    );
    git(outro, 'commit', '--quiet', '-am', 'selo(timeless): nasce');
    git(outro, 'push', '--quiet');

    const antes = gitDosSelos(amb()).atrasDoRemoto();
    expect(antes).toEqual({ semRemoto: false, atras: 0, aFrente: 0, buscadoEm: undefined });

    // Depois de uma busca explícita (do humano, ou de outra ferramenta), o aviso
    // aparece — com a data da busca.
    git(raiz, 'fetch', '--quiet');
    const depois = gitDosSelos(amb()).atrasDoRemoto();
    expect(depois.atras).toBe(1);
    expect(depois.buscadoEm).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('branch sem upstream não é "atrás de nada"', () => {
    git(raiz, 'checkout', '--quiet', '-b', 'solta');
    expect(gitDosSelos(amb()).atrasDoRemoto()).toEqual({
      semRemoto: true,
      atras: 0,
      aFrente: 0,
      buscadoEm: undefined,
    });
  });

  it('fora de um repositório, a falha é frase, não stack', () => {
    const semGit = mkdtempSync(join(tmpdir(), 'clickup-mcp-sem-git-'));
    try {
      const erro = (() => {
        try {
          gitDosSelos(ambienteDeTeste({ raiz: semGit })).estaSujo();
        } catch (e) {
          return e as Error;
        }
        return undefined;
      })();
      expect(erro).toBeInstanceOf(ErroEsperado);
      expect(erro?.message).toContain('o comando git falhou');
    } finally {
      rmSync(semGit, { recursive: true, force: true });
    }
  });
});
