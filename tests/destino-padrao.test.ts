/**
 * O **local padrão de criação**, por selo × template.
 *
 * O que estes testes protegem não é a resolução em si — é a ordem dela e o que
 * ela diz. Um padrão implícito que escolhe errado é pior que não ter padrão: a
 * lista nasce no lugar errado, com o nome certo, e ninguém olha de novo. Daí as
 * asserções serem sobre três coisas:
 *
 * 1. **a ordem** (argumento → `destinos` → `space_padrao`), e o conflito avisado
 *    em vez de silencioso;
 * 2. **a origem**, que viaja no estruturado e no texto — é a única frase que diz
 *    onde a lista nasceu num `aplicar` sem `destino`;
 * 3. **a forma**: o valor resolvido do cadastro passa pelo mesmo `parsearDestino`
 *    do digitado.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ErroDeValidacao } from '../src/core/erros.ts';
import { lerSelos } from '../src/core/selos/arquivo.ts';
import { definirDestinoDoTemplate } from '../src/core/selos/deltas.ts';
import { destinoPadrao } from '../src/core/selos/destinos.ts';
import type { GitSelos } from '../src/core/selos/git.ts';
import { validarSelos } from '../src/core/selos/schema.ts';
import { conferir } from '../src/mcp/tools/conferir_selos.ts';
import { definirDestino, textoDoDestino } from '../src/mcp/tools/selos.ts';
import { planejar, textoDePlanejar } from '../src/mcp/tools/templates.ts';
import { ambienteDeTeste, bancoDeTeste } from './ajuda.ts';

const FOLDER_DO_INSTAGRAM = 'folder:901800000001';
const SPACE_DO_SELO = '90177957205';

const CADASTRO =
  'logos:\n' +
  '  nome: Logos\n' +
  `  space_padrao: '${SPACE_DO_SELO}'\n` +
  '  destinos:\n' +
  `    posts-instagram: '${FOLDER_DO_INSTAGRAM}'\n` +
  '  grade:\n' +
  '    Copy:\n' +
  '      - { id: 1, nome: Kevin Camargo }\n' +
  'semnada:\n' +
  '  nome: SemNada\n' +
  '  grade:\n' +
  '    Copy: []\n';

describe('a resolução do destino padrão', () => {
  let dir: string;
  let caminho: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-destino-'));
    caminho = join(dir, 'selos.yaml');
    writeFileSync(caminho, CADASTRO, 'utf8');
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const amb = () => ambienteDeTeste({ caminhoDoCadastro: caminho });

  it('o destino do template ganha do `space_padrao`, e diz de onde veio', () => {
    const r = destinoPadrao(amb(), 'logos', 'posts-instagram');
    expect(r?.bruto).toBe(FOLDER_DO_INSTAGRAM);
    expect(r?.origem).toBe("destinos de 'logos'");
  });

  it('template sem destino próprio cai para o `space_padrao` do selo', () => {
    const r = destinoPadrao(amb(), 'logos', 'videos-youtube');
    expect(r?.bruto).toBe(`space:${SPACE_DO_SELO}`);
    expect(r?.origem).toBe("space_padrao de 'logos'");
  });

  it('selo sem nenhum dos dois não tem padrão — e isso não é erro aqui', () => {
    expect(destinoPadrao(amb(), 'semnada', 'posts-instagram')).toBeUndefined();
  });

  it('o selo é achado por nome, como em todo o resto do produto', () => {
    expect(destinoPadrao(amb(), 'Logos', 'posts-instagram')?.bruto).toBe(FOLDER_DO_INSTAGRAM);
  });

  it('a chave do template casa sem acento e sem maiúscula', () => {
    writeFileSync(caminho, CADASTRO.replace('posts-instagram:', 'Posts-Instagram:'), 'utf8');
    expect(destinoPadrao(amb(), 'logos', 'posts-instagram')?.bruto).toBe(FOLDER_DO_INSTAGRAM);
  });
});

describe('o `planejar` sem `destino`', () => {
  let dir: string;
  let caminho: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-destino-plano-'));
    caminho = join(dir, 'selos.yaml');
    writeFileSync(caminho, CADASTRO, 'utf8');
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const amb = () => ambienteDeTeste({ caminhoDoCadastro: caminho });

  const plano = (destino?: string) =>
    planejar({
      ambiente: amb(),
      template: 'posts-instagram',
      selo: 'logos',
      start: '2026-11-01',
      ...(destino === undefined ? {} : { destino }),
    });

  it('resolve o padrão do cadastro e diz a origem, no estruturado e no texto', () => {
    const s = plano();
    expect(s.destino).toBe(FOLDER_DO_INSTAGRAM);
    expect(s.destino_origem).toBe("destinos de 'logos'");
    // O texto é o contrato de quem não tem app (§3.4).
    expect(textoDePlanejar(s)).toContain(`Destino conferido: ${FOLDER_DO_INSTAGRAM} (destinos de 'logos')`);
  });

  it('o argumento ganha do padrão, e a origem passa a dizer `argumento`', () => {
    const s = plano(`space:${SPACE_DO_SELO}`);
    expect(s.destino).toBe(`space:${SPACE_DO_SELO}`);
    expect(s.destino_origem).toBe('argumento');
  });

  it('e o conflito entre os dois é AVISADO, não escondido nem recusado', () => {
    const s = plano(`space:${SPACE_DO_SELO}`);
    const aviso = s.avisos.find((a) => a.includes('difere do padrão'));
    expect(aviso).toBeDefined();
    // O aviso diz qual era o padrão: sem isso ele não ajuda a decidir nada.
    expect(aviso).toContain(FOLDER_DO_INSTAGRAM);
    expect(aviso).toContain('O informado é o que vale.');
  });

  it('destino igual ao padrão não gera aviso nenhum', () => {
    expect(plano(FOLDER_DO_INSTAGRAM).avisos.some((a) => a.includes('difere do padrão'))).toBe(false);
  });

  it('selo sem padrão nenhum planeja sem destino — planejar não exige um', () => {
    const s = planejar({ ambiente: amb(), template: 'sprint', vars: { numero: '12' }, selo: 'semnada' });
    expect(s.destino).toBeUndefined();
    expect(s.destino_origem).toBeUndefined();
  });
});

describe('o delta `definir_destino_do_template`', () => {
  let dir: string;
  let caminho: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-destino-delta-'));
    caminho = join(dir, 'selos.yaml');
    writeFileSync(caminho, 'novo:\n  nome: Novo\n  grade:\n    Copy: []\n', 'utf8');
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const amb = () => ambienteDeTeste({ caminhoDoCadastro: caminho });
  const delta = (template: string, destino: string) =>
    definirDestinoDoTemplate({ ambiente: amb(), selo: 'novo', template, destino, git: gitFalso() });

  it('escreve o mapa junto do cabeçalho, não depois da grade, e é idempotente', () => {
    const primeiro = delta('posts-instagram', FOLDER_DO_INSTAGRAM);
    expect(primeiro.mudou).toBe(true);
    expect(primeiro.mensagem).toBe(`selo(novo): destino de posts-instagram ${FOLDER_DO_INSTAGRAM}`);

    // É a asserção que pega a regressão do `setIn`, que acrescentaria no FIM do
    // mapa — depois das quinze linhas da grade, longe de onde alguém procura.
    expect(readFileSync(caminho, 'utf8')).toContain(
      `nome: Novo\n  destinos:\n    posts-instagram: '${FOLDER_DO_INSTAGRAM}'\n  grade:`,
    );

    const segundo = delta('posts-instagram', FOLDER_DO_INSTAGRAM);
    expect(segundo.mudou).toBe(false);
    expect(segundo.commit).toBeUndefined();
  });

  it('o segundo template entra no mesmo mapa, sem apagar o primeiro', () => {
    delta('posts-instagram', FOLDER_DO_INSTAGRAM);
    delta('videos-youtube', 'folder:901800000002');

    expect(lerSelos(amb())['novo']?.destinos).toEqual({
      'posts-instagram': FOLDER_DO_INSTAGRAM,
      'videos-youtube': 'folder:901800000002',
    });
  });

  it('trocar o destino de um template diz de onde para onde', () => {
    delta('posts-instagram', FOLDER_DO_INSTAGRAM);
    const r = delta('posts-instagram', 'folder:901800000009');
    expect(r.detalhe).toContain(FOLDER_DO_INSTAGRAM);
    expect(r.detalhe).toContain('folder:901800000009');
  });

  it('destino sem a forma `space:<id>`/`folder:<id>` recusa, e nada chega ao disco', () => {
    const antes = readFileSync(caminho, 'utf8');
    expect(pegarErro(() => delta('posts-instagram', '901800000001')).message).toContain(
      'não tem a forma space:<id> ou folder:<id>',
    );
    expect(pegarErro(() => delta('posts-instagram', 'list:901800000001')).message).toContain(
      'não tem a forma',
    );
    expect(readFileSync(caminho, 'utf8')).toBe(antes);
  });

  it('a ferramenta recusa template que não existe, listando os que existem', () => {
    const banco = bancoDeTeste();
    try {
      const erro = pegarErro(() =>
        definirDestino(
          { ambiente: amb(), db: banco.db, git: gitFalso() },
          'novo',
          'posts-no-orkut',
          FOLDER_DO_INSTAGRAM,
        ),
      );
      expect(erro.message).toContain("não existe template 'posts-no-orkut'");
      expect((erro as { frase?: string }).frase).toContain('posts-instagram');
    } finally {
      banco.fechar();
    }
  });

  it('qualquer destino de forma válida é cadastrado, sem aviso de allowlist', () => {
    const banco = bancoDeTeste();
    try {
      const s = definirDestino(
        { ambiente: amb(), db: banco.db, git: gitFalso() },
        'novo',
        'posts-instagram',
        FOLDER_DO_INSTAGRAM,
      );
      expect(s.mudou).toBe(true);
      expect(textoDoDestino(s)).not.toContain('allowlist');
      expect(lerSelos(amb())['novo']?.destinos?.['posts-instagram']).toBe(FOLDER_DO_INSTAGRAM);
    } finally {
      banco.fechar();
    }
  });
});

/** O erro de carregar um cadastro cujo único conteúdo é o mapa `destinos` dado. */
const comDestinos = (corpo: string) =>
  pegarErro(() =>
    validarSelos(
      { logos: { nome: 'Logos', destinos: JSON.parse(corpo), grade: { Copy: [] } } },
      '/tmp/selos.yaml',
    ),
  );

describe('o cadastro recusa destino mal formado no carregamento', () => {
  it('id sem o prefixo de tipo é recusado pelo schema', () => {
    expect(comDestinos('{"posts-instagram":"901800000001"}')).toBeInstanceOf(ErroDeValidacao);
  });

  it('chave vazia é recusada com a frase que diz por quê', () => {
    expect(comDestinos(`{"":"${FOLDER_DO_INSTAGRAM}"}`).message).toContain('não casa com nenhum template');
  });

  it('duas chaves para o mesmo template recusam: qual valeria dependeria da ordem', () => {
    const erro = comDestinos(
      `{"posts-instagram":"${FOLDER_DO_INSTAGRAM}","Posts-Instagram":"folder:901800000002"}`,
    );
    expect(erro.message).toContain('o mesmo template sem acento e sem maiúscula');
  });
});

describe('a deriva de destino no `conferir_selos`', () => {
  let dir: string;
  let caminho: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-destino-deriva-'));
    caminho = join(dir, 'selos.yaml');
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('destino de template que não existe mais é DITO, com a ação de corrigir', () => {
    writeFileSync(
      caminho,
      'logos:\n' +
        '  nome: Logos\n' +
        '  destinos:\n' +
        `    posts-no-orkut: '${FOLDER_DO_INSTAGRAM}'\n` +
        '  grade:\n' +
        '    Copy:\n' +
        '      - { id: 1, nome: Kevin Camargo }\n',
      'utf8',
    );

    const banco = bancoDeTeste();
    try {
      // O cache precisa de ao menos um membro: cache vazio faz `conferirSelos`
      // recusar, para não reportar o cadastro inteiro como desaparecido.
      banco.db
        .prepare(
          'INSERT INTO clickup_members (clickup_user_id, username, email, team_id, seen_at) ' +
            'VALUES (1, ?, ?, ?, ?)',
        )
        .run('Kevin Camargo', 'kevin@barca.cc', '9000000', '2026-10-28T12:00:00.000Z');

      const s = conferir({
        ambiente: ambienteDeTeste({ caminhoDoCadastro: caminho }),
        db: banco.db,
        git: gitFalso(),
      });

      expect(s.destinos_orfaos).toEqual([
        { selo: 'logos', template: 'posts-no-orkut', destino: FOLDER_DO_INSTAGRAM },
      ]);
      // Órfão conta como fora de ordem: ele não dá erro nenhum, a resolução cai
      // para o space e a lista nasce na raiz. É o lugar errado parecendo o certo.
      expect(s.em_ordem).toBe(false);
    } finally {
      banco.fechar();
    }
  });
});

function gitFalso(): GitSelos {
  return {
    estaSujo: () => false,
    commitar: () => 'c0ffee0',
    atrasDoRemoto: () => ({ semRemoto: true, atras: 0, aFrente: 0, buscadoEm: undefined }),
  };
}

function pegarErro(f: () => unknown): Error {
  try {
    f();
  } catch (e) {
    return e as Error;
  }
  throw new Error('esperava um erro, e não houve nenhum');
}
