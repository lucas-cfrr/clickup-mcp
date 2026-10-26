import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ErroDeValidacao } from '../src/core/erros.ts';
import { lerTabelaDeEquipes, parsearCsv } from '../src/core/selos/csv.ts';
import { dividirNomes, normalizar, padraoDeNome, resolverUsuarios } from '../src/core/selos/nomes.ts';

const EQUIPE = [
  { id: 1, username: 'Gabriela de Moraes Leal', email: 'gabriela@barca.cc' },
  { id: 2, username: 'Mariana Taveira', email: 'mariana@barca.cc' },
  { id: 3, username: 'Emily Lima', email: 'emily@barca.cc' },
  { id: 4, username: 'Emily Lima Souza', email: 'emily.souza@barca.cc' },
  { id: 5, username: 'Miguel Moraes', email: 'miguel@barca.cc' },
  { id: 6, username: 'Ana Paula', email: 'ana.paula@barca.cc' },
  { id: 7, username: 'Ana Clara', email: 'ana.clara@barca.cc' },
];

// O padrão espera o alvo JÁ normalizado — é assim que `resolverUsuarios` o usa,
// e é o que faz `Edicao` casar com `Edição`: a normalização é dos dois lados.
const casa = (nome: string, alvo: string) => padraoDeNome(nome).test(normalizar(alvo));

describe('casamento de nome (1.5, porte do assignments.py)', () => {
  it('casa palavras em ordem, com qualquer coisa entre elas (§12)', () => {
    expect(casa('Gabriela Leal', 'Gabriela de Moraes Leal')).toBe(true);
    expect(casa('Morae', 'Miguel Moraes')).toBe(true);
  });

  it('`Ana` NÃO casa com `Mariana` — é o `\\b` que compra isso (§12)', () => {
    expect(casa('Ana', 'Mariana Taveira')).toBe(false);
    expect(casa('Ana', 'Ana Paula')).toBe(true);
  });

  it('ignora acento e maiúscula nos dois lados (§12)', () => {
    expect(casa('Edicao', 'Edição')).toBe(true);
    expect(casa('Edição', 'Edicao')).toBe(true);
  });

  it('parte a célula em pessoas: `e`, vírgula, ponto e vírgula, barra', () => {
    expect(dividirNomes('Gabriela Leal e Gabriel Ribeiro')).toEqual(['Gabriela Leal', 'Gabriel Ribeiro']);
    expect(dividirNomes('A, B; C / D')).toEqual(['A', 'B', 'C', 'D']);
    expect(dividirNomes('')).toEqual([]);
    // `e` só separa quando é palavra solta: não parte um nome que a contém.
    expect(dividirNomes('Esther')).toEqual(['Esther']);
  });
});

describe('resolverUsuarios (1.5)', () => {
  it('resolve nome parcial para a pessoa certa', () => {
    const r = resolverUsuarios(EQUIPE, ['Gabriela Leal', 'Miguel Morae']);
    expect(r.map((x) => x.membro.id)).toEqual([1, 5]);
    // O rótulo guardado é o texto de ORIGEM, não o nome de hoje (▲1).
    expect(r.map((x) => x.rotulo)).toEqual(['Gabriela Leal', 'Miguel Morae']);
  });

  it('igualdade exata tem prioridade sobre o padrão', () => {
    // `Emily Lima` casaria por padrão com `Emily Lima Souza` também; o exato
    // decide, e sem essa prioridade o cadastro de hoje seria ambíguo.
    expect(resolverUsuarios(EQUIPE, ['Emily Lima'])[0]?.membro.id).toBe(3);
  });

  it('casa por e-mail quando o nome não resolve', () => {
    expect(resolverUsuarios(EQUIPE, ['ana.clara'])[0]?.membro.id).toBe(7);
  });

  it('ambíguo falha dizendo as opções', () => {
    const erro = pegarErro(() => resolverUsuarios(EQUIPE, ['Ana']));
    expect(erro).toBeInstanceOf(ErroDeValidacao);
    expect(erro.message).toContain("'Ana': ambíguo (Ana Paula, Ana Clara)");
  });

  it('a falha é AGREGADA: todos os problemas de uma vez', () => {
    const erro = pegarErro(() =>
      resolverUsuarios(EQUIPE, ['Ana', 'Fulano de Tal', 'Emily Lima']),
    ) as ErroDeValidacao;
    expect(erro.problemas).toEqual([
      "'Ana': ambíguo (Ana Paula, Ana Clara)",
      "'Fulano de Tal': nenhum membro do workspace encontrado",
    ]);
  });
});

describe('equipes.csv (1.5)', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-csv-'));
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function csv(conteudo: string): string {
    const caminho = join(dir, 'equipes.csv');
    writeFileSync(caminho, conteudo, 'utf8');
    return caminho;
  }

  it('tolera BOM, CRLF, aspas e vírgula dentro da célula', () => {
    const linhas = parsearCsv('﻿a,b\r\n"Souza, Ana","diz ""oi"""\r\n');
    expect(linhas).toEqual([
      ['a', 'b'],
      ['Souza, Ana', 'diz "oi"'],
    ]);
  });

  it('lê a tabela na ordem do arquivo, com célula vazia virando lista vazia', () => {
    const t = lerTabelaDeEquipes(csv('Tarefas,Logos,Teste\nCopy,Kevin,Lucas\nWeb,,Lucas\n'));
    expect(t.chave).toBe('Tarefas');
    expect([...t.equipes.keys()]).toEqual(['Logos', 'Teste']);
    expect(t.equipes.get('Logos')).toEqual([
      { linha: 'Copy', pessoas: ['Kevin'] },
      { linha: 'Web', pessoas: [] },
    ]);
  });

  it('linha sem função é sobra de planilha, não erro', () => {
    const t = lerTabelaDeEquipes(csv('Tarefas,Logos\nCopy,Kevin\n,\nWeb,Ana\n'));
    expect(t.equipes.get('Logos')?.map((l) => l.linha)).toEqual(['Copy', 'Web']);
  });

  it('coluna chave é achada sem acento e sem maiúscula', () => {
    expect(lerTabelaDeEquipes(csv('TAREFAS,Logos\nCopy,Kevin\n'), 'tarefas').chave).toBe('TAREFAS');
  });

  it('coluna chave que não existe lista as que existem', () => {
    const erro = pegarErro(() => lerTabelaDeEquipes(csv('Tarefas,Logos\nCopy,Kevin\n'), 'Funcoes'));
    expect(erro.message).toContain("coluna 'Funcoes' não existe");
  });

  it('arquivo que não existe diz o que o arquivo é', () => {
    expect(pegarErro(() => lerTabelaDeEquipes(join(dir, 'nao-existe.csv'))).message).toContain(
      'tabela de equipes não encontrada',
    );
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
