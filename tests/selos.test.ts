import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ambienteDeTeste } from './ajuda.ts';
import { ErroDeValidacao, ErroEsperado } from '../src/core/erros.ts';
import {
  caminhoDoArquivoDeSelos,
  editarArquivoDeSelos,
  lerSelo,
  lerSelos,
} from '../src/core/selos/arquivo.ts';
import { normalizar } from '../src/core/selos/nomes.ts';
import { rotuloDe, validarSelos } from '../src/core/selos/schema.ts';

/** Um cadastro mínimo, com comentário e âncora — os dois têm de sobreviver. */
const CADASTRO = `# A grade de tarefas × executores. Este comentário é documentação.
logos:
  nome: Logos
  space_padrao: '90177957205'
  vars: {canal: '@logos'}
  grade:
    Copy: &time_copy
      - {id: 123456, nome: Gabriela de Moraes Leal, rotulo: Gabriela Leal}
    Design:
      - {id: 234567, nome: Kevin Camargo, rotulo: Kevin}
    Edicao: []            # linha sem ninguém FICA, com célula vazia (§4.3)
    Postagem: *time_copy
psicologia:
  nome: Psicologia
  grade:
    Copy: []
`;

describe('cadastro de selo: schema (1.1)', () => {
  it('aceita o arquivo de verdade deste repo', () => {
    // Esta é a guarda contra um commit que deixe o cadastro ilegível: ele é
    // editado à mão e por ferramenta, e um YAML inválido aqui só apareceria no
    // meio de um plano.
    const selos = lerSelos(ambienteDeTeste());
    expect(Object.keys(selos)).toEqual(['realpolitik', 'logos', 'timeless', 'psicologia', 'teste']);

    for (const [slug, selo] of Object.entries(selos)) {
      expect(Object.keys(selo.grade), slug).toEqual([
        'Copy',
        'Web',
        'Design',
        'Edicao',
        'Postagem',
        'Roteiro',
      ]);
      for (const pessoas of Object.values(selo.grade)) {
        for (const p of pessoas) {
          expect(p.id, `${slug}: ${p.nome}`).toBeGreaterThan(0);
          expect(p.nome.length, slug).toBeGreaterThan(0);
        }
      }
    }
  });

  it('diz arquivo, selo e campo quando o tipo está errado', () => {
    const erro = pegarErro(() =>
      validarSelos(
        { logos: { nome: 'Logos', grade: { Copy: [{ id: 'cento e vinte', nome: 'X' }] } } },
        'selos/selos.yaml',
      ),
    );
    expect(erro).toBeInstanceOf(ErroDeValidacao);
    expect(erro.message).toContain('selos/selos.yaml');
    expect(erro.message).toContain("selo 'logos'");
    expect(erro.message).toContain('campo grade.Copy[0].id');
    // Locale pt do zod: a frase de tipo também é pt-BR, não "expected number".
    expect(erro.message).toContain('Tipo inválido');
  });

  it('recusa nome de linha com menos de 3 caracteres, dizendo por quê', () => {
    const erro = pegarErro(() => validarSelos({ logos: { nome: 'Logos', grade: { A: [] } } }, 'x.yaml'));
    expect(erro.message).toContain("linha 'A'");
    expect(erro.message).toContain('contém');
    expect(erro.message).toContain('todas as tarefas do template');
  });

  it('junta TODOS os problemas, não só o primeiro', () => {
    const erro = pegarErro(() =>
      validarSelos({ logos: { nome: 'Logos', grade: { A: [], Be: [] } } }, 'x.yaml'),
    ) as ErroDeValidacao;
    expect(erro.problemas.length).toBe(2);
  });

  it('recusa duas linhas que são a mesma sem acento', () => {
    const erro = pegarErro(() =>
      validarSelos({ logos: { nome: 'Logos', grade: { Edicao: [], Edição: [] } } }, 'x.yaml'),
    );
    expect(erro.message).toContain('mesma sem acento');
  });

  it('recusa dois selos que são o mesmo sem acento e sem maiúscula', () => {
    const erro = pegarErro(() =>
      validarSelos({ logos: { nome: 'Logos', grade: {} }, Logos: { nome: 'Logos', grade: {} } }, 'x.yaml'),
    );
    expect(erro.message).toContain('ambíguos');
  });

  it('recusa o mesmo id duas vezes na mesma célula', () => {
    const erro = pegarErro(() =>
      validarSelos(
        {
          logos: {
            nome: 'Logos',
            grade: {
              Copy: [
                { id: 7, nome: 'A' },
                { id: 7, nome: 'A' },
              ],
            },
          },
        },
        'x.yaml',
      ),
    );
    expect(erro.message).toContain('duas vezes na mesma célula');
  });

  it('recusa campo que não existe, em vez de ignorar o erro de digitação', () => {
    const erro = pegarErro(() =>
      validarSelos(
        { logos: { nome: 'Logos', grade: { Copy: [{ id: 7, nome: 'A', rotulos: 'A' }] } } },
        'x.yaml',
      ),
    );
    expect(erro.message).toContain('rotulos');
  });

  it('o rotulo cai para o nome quando está ausente (▲1)', () => {
    expect(rotuloDe({ id: 1, nome: 'Emily Lima', rotulo: 'Emily' })).toBe('Emily');
    expect(rotuloDe({ id: 1, nome: 'Emily Lima' })).toBe('Emily Lima');
  });

  it('normalizar tira acento e maiúscula', () => {
    expect(normalizar('Edição')).toBe('edicao');
    expect(normalizar('  RealPolitik ')).toBe('realpolitik');
  });
});

describe('cadastro de selo: arquivo (1.2)', () => {
  let dir: string;
  let caminho: string;

  const amb = () => ambienteDeTeste({ caminhoDoCadastro: caminho });

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-selos-'));
    caminho = join(dir, 'selos.yaml');
    writeFileSync(caminho, CADASTRO, 'utf8');
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('acha o selo sem diferenciar acento e maiúscula (§4.3)', () => {
    expect(lerSelo(amb(), 'LOGOS').slug).toBe('logos');
    expect(lerSelo(amb(), 'Psicología').slug).toBe('psicologia');
  });

  it('selo inexistente lista os que existem', () => {
    const erro = pegarErro(() => lerSelo(amb(), 'marte'));
    expect(erro).toBeInstanceOf(ErroEsperado);
    expect((erro as ErroEsperado).frase).toContain('logos, psicologia');
  });

  it('relê o arquivo a cada leitura — `git pull` é visto sem reiniciar', () => {
    expect(Object.keys(lerSelos(amb()))).toEqual(['logos', 'psicologia']);
    writeFileSync(caminho, `${CADASTRO}timeless:\n  nome: Timeless\n  grade: {}\n`, 'utf8');
    expect(Object.keys(lerSelos(amb()))).toEqual(['logos', 'psicologia', 'timeless']);
  });

  it('comentário e âncora sobrevivem a um delta (§4.4)', () => {
    const mudou = editarArquivoDeSelos(amb(), (doc) => {
      doc.addIn(['logos', 'grade', 'Design'], { id: 999, nome: 'Ana Clara', rotulo: 'Ana' });
      return true;
    });

    const texto = readFileSync(caminho, 'utf8');
    expect(mudou).toBe(true);
    expect(texto).toContain('Este comentário é documentação');
    expect(texto).toContain('linha sem ninguém FICA');
    expect(texto).toContain('&time_copy');
    expect(texto).toContain('*time_copy');
    expect(texto).toContain('Ana Clara');
    // A célula vazia continua lá: o delta não apaga o que não foi enviado.
    expect(lerSelos(amb())['logos']?.grade['Edicao']).toEqual([]);
  });

  it('mutação que não muda nada não grava (pedir o que já está lá)', () => {
    const antes = readFileSync(caminho, 'utf8');
    expect(editarArquivoDeSelos(amb(), () => false)).toBe(false);
    expect(readFileSync(caminho, 'utf8')).toBe(antes);
  });

  it('delta que produziria cadastro inválido não chega ao disco', () => {
    const antes = readFileSync(caminho, 'utf8');
    const erro = pegarErro(() =>
      editarArquivoDeSelos(amb(), (doc) => {
        doc.setIn(['logos', 'grade', 'Up'], []);
        return true;
      }),
    );
    expect(erro).toBeInstanceOf(ErroDeValidacao);
    expect(readFileSync(caminho, 'utf8')).toBe(antes);
  });

  it('recusa marcador de conflito de merge, com a linha', () => {
    writeFileSync(
      caminho,
      `logos:\n<<<<<<< HEAD\n  nome: Logos\n=======\n  nome: LOGOS\n>>>>>>> outro\n`,
      'utf8',
    );
    const erro = pegarErro(() => lerSelos(amb()));
    expect(erro.message).toContain('marcador de conflito de merge na linha 2');
  });

  it('arquivo que não existe diz onde o cadastro mora', () => {
    const erro = pegarErro(() =>
      lerSelos(ambienteDeTeste({ caminhoDoCadastro: join(dir, 'nao-existe.yaml') })),
    );
    expect((erro as ErroEsperado).frase).toContain('CLICKUP_MCP_RAIZ');
  });

  it('YAML quebrado não vira erro de schema', () => {
    writeFileSync(caminho, 'logos:\n  nome: Logos\n   grade: {}\n', 'utf8');
    expect(pegarErro(() => lerSelos(amb())).message).toContain('não é YAML válido');
  });

  it('o caminho padrão é selos/selos.yaml na raiz do repo (B1b)', () => {
    expect(caminhoDoArquivoDeSelos('/qualquer/raiz')).toBe('/qualquer/raiz/selos/selos.yaml');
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
