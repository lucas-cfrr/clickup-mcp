import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ambienteDeTeste } from './ajuda.ts';
import { ErroDeValidacao, ErroEsperado } from '../src/core/erros.ts';
import { lerSelos } from '../src/core/selos/arquivo.ts';
import { CAMINHO_RELATIVO_DO_CADASTRO, gitDosSelos } from '../src/core/selos/git.ts';
import { importarEquipesCsv } from '../src/core/selos/importar.ts';

const MEMBROS = [
  { id: 101321611, username: 'Kevin Camargo', email: 'kevin.camargo@barca.cc' },
  { id: 101322999, username: 'Matheus Isidoro', email: 'isidoro@barca.cc' },
  { id: 1, username: 'Gabriela de Moraes Leal', email: 'gabriela@barca.cc' },
  { id: 2, username: 'Gabriel Ribeiro', email: 'gabriel@barca.cc' },
  { id: 308646478, username: 'Emily Lima', email: 'emily@barca.cc' },
  { id: 3, username: 'Gustavo Sanches Moreira Osório', email: 'gustavo@barca.cc' },
];

const CADASTRO = `# comentário de uso
logos:
  nome: Logos
  grade:
    Copy: []
    Web: []
realpolitik:
  nome: RealPolitik
  grade:
    Copy: []
    Design: []
`;

const CSV = `Tarefas,RealPolitik,Logos
Copy,Gabriela Leal e Gabriel Ribeiro,Kevin
Design,Gabriela Leal,
Postagem,Emily Lima,Emily
`;

describe('importar equipes.csv (1.5)', () => {
  let raiz: string;
  let caminho: string;

  const amb = () => ambienteDeTeste({ raiz });
  let csv: string;

  const git = (dir: string, ...args: readonly string[]) =>
    execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

  beforeEach(() => {
    raiz = mkdtempSync(join(tmpdir(), 'clickup-mcp-import-'));
    execFileSync('git', ['init', '-b', 'master', raiz], { stdio: 'ignore' });
    git(raiz, 'config', 'user.name', 'Teste');
    git(raiz, 'config', 'user.email', 'teste@exemplo.invalido');

    mkdirSync(join(raiz, 'selos'));
    caminho = join(raiz, CAMINHO_RELATIVO_DO_CADASTRO);
    writeFileSync(caminho, CADASTRO, 'utf8');
    csv = join(raiz, 'equipes.csv');
    writeFileSync(csv, CSV, 'utf8');
    git(raiz, 'add', '.');
    git(raiz, 'commit', '--quiet', '-m', 'seed');
  });

  afterEach(() => rmSync(raiz, { recursive: true, force: true }));

  const importar = (aplicar: boolean) =>
    importarEquipesCsv({
      ambiente: amb(),
      caminhoDoCsv: csv,
      membros: MEMBROS,
      aplicar,
      git: gitDosSelos(amb()),
    });

  it('a prévia não escreve e não commita', () => {
    const antes = readFileSync(caminho, 'utf8');
    const r = importar(false);

    expect(r.aplicado).toBe(false);
    expect(r.commit).toBeUndefined();
    expect(readFileSync(caminho, 'utf8')).toBe(antes);
    expect(git(raiz, 'rev-list', '--count', 'HEAD').trim()).toBe('1');
    // 2 colunas × 3 linhas = 6 células; 6 atribuições, porque `RealPolitik/Copy`
    // tem duas pessoas e `Logos/Design` é vazia.
    expect(r.celulas).toHaveLength(6);
    expect(r.atribuicoes).toBe(6);
    expect(r.pessoas).toBe(4);
  });

  it('guarda id, nome de hoje e rótulo de origem — o rótulo só quando difere (▲1)', () => {
    const r = importar(false);
    const copyDoLogos = r.celulas.find((c) => c.selo === 'logos' && c.linha === 'Copy');
    const postagem = r.celulas.find((c) => c.selo === 'realpolitik' && c.linha === 'Postagem');

    expect(copyDoLogos?.pessoas).toEqual([{ id: 101321611, nome: 'Kevin Camargo', rotulo: 'Kevin' }]);
    // `Emily Lima` é igual ao nome de hoje: repetir o texto seria ruído.
    expect(postagem?.pessoas).toEqual([{ id: 308646478, nome: 'Emily Lima' }]);
  });

  it('`Emily` e `Emily Lima` são dois rótulos da MESMA pessoa (▲1)', () => {
    const r = importar(false);
    const comEmily = r.celulas.filter((c) => c.pessoas.some((p) => p.id === 308646478));

    expect(comEmily).toHaveLength(2);
    expect(comEmily.map((c) => c.pessoas[0]?.rotulo ?? c.pessoas[0]?.nome).sort()).toEqual([
      'Emily',
      'Emily Lima',
    ]);
  });

  it('aplicar escreve UM commit e deixa uma pessoa por linha no YAML', () => {
    const r = importar(true);

    expect(r.aplicado).toBe(true);
    expect(git(raiz, 'rev-list', '--count', 'HEAD').trim()).toBe('2');
    expect(git(raiz, 'log', '-1', '--format=%s').trim()).toBe(r.mensagemDoCommit);
    expect(r.mensagemDoCommit).toContain('6 células em 2 selos, 6 atribuições (4 pessoas)');

    const texto = readFileSync(caminho, 'utf8');
    expect(texto).toContain('# comentário de uso');
    // Uma pessoa por linha, em mapa compacto: é o §4.1 pedindo diff legível.
    expect(texto).toContain('      - { id: 101321611, nome: Kevin Camargo, rotulo: Kevin }');
    // Duas pessoas na mesma célula viram duas linhas.
    expect(texto).toContain(
      '      - { id: 1, nome: Gabriela de Moraes Leal, rotulo: Gabriela Leal }\n      - { id: 2, nome: Gabriel Ribeiro }',
    );
    // Célula vazia continua vazia, e a linha FICA (§4.3).
    expect(lerSelos(amb())['logos']?.grade['Design']).toEqual([]);
  });

  it('nome longo continua numa linha só — o diff legível é o ponto do formato', () => {
    writeFileSync(csv, 'Tarefas,Logos\nCopy,Gustavo Sanches\n', 'utf8');
    importar(true);

    const texto = readFileSync(caminho, 'utf8');
    expect(texto).toContain(
      '      - { id: 3, nome: Gustavo Sanches Moreira Osório, rotulo: Gustavo Sanches }',
    );
    // O default do `yaml` embrulha em 80 colunas e partiria isto em cinco linhas.
    expect(texto.split('\n').filter((l) => l.trim() === '{' || l.trim() === '}')).toEqual([]);
  });

  it('linha que não existia na grade nasce com a importação, e é dito', () => {
    const r = importar(false);
    expect(r.celulas.filter((c) => c.linhaNova).map((c) => `${c.selo}/${c.linha}`)).toEqual([
      'realpolitik/Postagem',
      'logos/Design',
      'logos/Postagem',
    ]);
  });

  it('nome que não resolve aborta ANTES de escrever, com a lista completa', () => {
    writeFileSync(csv, 'Tarefas,Logos\nCopy,Fulano\nWeb,Ciclano\n', 'utf8');
    const antes = readFileSync(caminho, 'utf8');

    const erro = pegarErro(() => importar(true)) as ErroDeValidacao;
    expect(erro).toBeInstanceOf(ErroDeValidacao);
    expect(erro.problemas).toHaveLength(2);
    expect(readFileSync(caminho, 'utf8')).toBe(antes);
    expect(git(raiz, 'rev-list', '--count', 'HEAD').trim()).toBe('1');
  });

  it('coluna sem selo correspondente é AVISO, não falha', () => {
    writeFileSync(csv, 'Tarefas,Logos,Marte\nCopy,Kevin,Kevin\n', 'utf8');
    const r = importar(false);

    expect(r.avisos).toHaveLength(1);
    expect(r.avisos[0]).toContain("a coluna 'Marte' do CSV não tem selo correspondente");
    expect(r.celulas.every((c) => c.selo === 'logos')).toBe(true);
  });

  it('nenhuma coluna casando é falha, não aviso', () => {
    writeFileSync(csv, 'Tarefas,Marte,Vênus\nCopy,Kevin,Kevin\n', 'utf8');
    const erro = pegarErro(() => importar(false));
    expect(erro).toBeInstanceOf(ErroEsperado);
    expect(erro.message).toContain('nenhuma coluna');
  });

  it('cadastro sujo recusa a importação, como qualquer delta (§4.4)', () => {
    writeFileSync(caminho, `${CADASTRO}# editado à mão\n`, 'utf8');
    expect(pegarErro(() => importar(true)).message).toContain('modificado e não commitado');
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
