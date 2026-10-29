import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ehErroEsperado } from '../src/core/erros.ts';
import { planHash, planoCanonico } from '../src/core/plano/hash.ts';
import { montarPlano } from '../src/core/plano/montar.ts';
import { type EspecAvulsa, shaDaEspec, TEMPLATE_AVULSO, templateDaEspec } from '../src/core/plano/avulso.ts';
import { deIso } from '../src/core/template/datas.ts';
import { ambienteDeTeste } from './ajuda.ts';

/**
 * A espec efêmera (fase 4c, tarefa 4) — e **a asserção que decide o desenho**:
 * o mesmo conjunto de tarefas, montado por um template de arquivo e por uma
 * espec em memória, tem de dar o **mesmo `plan_hash`**.
 *
 * Se divergissem, a espec não estaria entrando no caminho que existe: estaria
 * do lado dele, com as seis garantias do §17 valendo só para um dos dois. O
 * hash é como isso é medido, porque ele é calculado sobre o `Plano` — e o
 * `Plano` é o que vai ser criado.
 */
const QUARTA = deIso('2026-11-11');

/** O template de arquivo, escrito num diretório temporário para esta suíte. */
let dir: string;
let AMB: ReturnType<typeof ambienteDeTeste>;

const YAML = `list:
  name: "Pedido do cliente"
tasks:
  - name: "Landing page do lançamento"
    descricao: "o briefing veio por e-mail"
    vence_em: "2026-11-20"
    subtasks:
      - name: Copy
        vence_em_dias: -5
      - name: Design
        vence_em_dias: -2
`;

const ESPEC: EspecAvulsa = {
  destino: { tipo: 'space', id: '90177957205' },
  lista: 'Pedido do cliente',
  hoje: QUARTA,
  tarefa: {
    nome: 'Landing page do lançamento',
    descricao: 'o briefing veio por e-mail',
    // A MESMA data, dita como expressão: é o que prova que a borda resolve antes
    // de o plano existir, e que o hash não depende de como a data foi escrita.
    vence_em: '20/11/2026',
    subtarefas: [
      { nome: 'Copy', vence_em_dias: -5 },
      { nome: 'Design', vence_em_dias: -2 },
    ],
  },
};

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-avulso-'));
  writeFileSync(join(dir, 'pedido-de-arquivo.yaml'), YAML);
  AMB = ambienteDeTeste({ diretorioDeTemplates: dir });
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('o plan_hash é o mesmo pelos dois caminhos', () => {
  it('template de arquivo e espec efêmera produzem o MESMO hash', () => {
    const doArquivo = montarPlano({ ambiente: AMB, template: 'pedido-de-arquivo' });
    const daEspec = montarPlano({ ambiente: AMB, espec: templateDaEspec(ESPEC) });

    expect(planoCanonico(daEspec.plano)).toBe(planoCanonico(doArquivo.plano));
    expect(planHash(daEspec.plano, 'pk_…abc')).toBe(planHash(doArquivo.plano, 'pk_…abc'));
  });

  it('a espec vira slug `(avulso)` e sha do canônico, não do arquivo', () => {
    const daEspec = montarPlano({ ambiente: AMB, espec: templateDaEspec(ESPEC) });
    expect(daEspec.slug).toBe(TEMPLATE_AVULSO);
    expect(daEspec.sha).toMatch(/^[0-9a-f]{64}$/);
    expect(daEspec.sha).toBe(shaDaEspec(templateDaEspec(ESPEC)));
  });

  it('o sha não muda com a ordem em que o pedido foi escrito', () => {
    const invertida: EspecAvulsa = {
      hoje: QUARTA,
      tarefa: ESPEC.tarefa,
      lista: ESPEC.lista,
      destino: ESPEC.destino,
    };
    expect(shaDaEspec(templateDaEspec(invertida))).toBe(shaDaEspec(templateDaEspec(ESPEC)));
  });

  it('pedido diferente, sha diferente — senão a procedência não afirma nada', () => {
    const outro = templateDaEspec({ ...ESPEC, tarefa: { ...ESPEC.tarefa, nome: 'Outra coisa' } });
    expect(shaDaEspec(outro)).not.toBe(shaDaEspec(templateDaEspec(ESPEC)));
  });
});

describe('o nome da lista, por tipo de destino', () => {
  it('com list:<id> o nome é sintetizado e `lista` é RECUSADA', () => {
    const naLista = templateDaEspec({
      ...ESPEC,
      destino: { tipo: 'list', id: '901234567' },
      lista: undefined,
    });
    expect(naLista.list.name).toBe('list:901234567');

    try {
      templateDaEspec({ ...ESPEC, destino: { tipo: 'list', id: '901234567' } });
      expect.unreachable('deveria ter sido recusado');
    } catch (erro) {
      expect(ehErroEsperado(erro)).toBe(true);
      const frase = ehErroEsperado(erro) ? erro.frase : '';
      expect(frase).toContain('já existe');
      expect(frase).toContain('space:<id>');
    }
  });

  it('com space:/folder: o nome é obrigatório, com a frase que diz por quê', () => {
    try {
      templateDaEspec({ ...ESPEC, lista: '   ' });
      expect.unreachable('deveria ter sido recusado');
    } catch (erro) {
      expect(ehErroEsperado(erro)).toBe(true);
      const frase = ehErroEsperado(erro) ? erro.frase : '';
      expect(frase).toContain('precisa de nome');
      expect(frase).toContain('list:<id>');
    }
  });
});

describe('a espec recusa antes de montar plano nenhum', () => {
  it('tarefa sem nome, dizendo onde ela está na árvore', () => {
    try {
      templateDaEspec({
        ...ESPEC,
        tarefa: { nome: 'Mãe', subtarefas: [{ nome: '  ' }] },
      });
      expect.unreachable('deveria ter sido recusado');
    } catch (erro) {
      expect(ehErroEsperado(erro)).toBe(true);
      expect(ehErroEsperado(erro) ? erro.message : '').toContain('Mãe → (sem nome)');
    }
  });

  it('vence_em e vence_em_dias juntos, já na espec', () => {
    expect(() =>
      templateDaEspec({
        ...ESPEC,
        tarefa: { nome: 'Mãe', vence_em: 'hoje', vence_em_dias: 2 },
      }),
    ).toThrow(/ao mesmo tempo/);
  });

  it('expressão de data que não casa forma nenhuma morre aqui, não no ClickUp', () => {
    expect(() => templateDaEspec({ ...ESPEC, tarefa: { nome: 'Mãe', vence_em: 'semana que vem' } })).toThrow(
      /não é uma data que eu saiba ler/,
    );
  });

  /**
   * `{{...}}` no texto de um avulso: a recusa é **aqui**, e com a frase certa.
   *
   * Sem ela, o placeholder atravessa até o `variaveisNecessarias`, e a recusa
   * passa a ser "faltam variáveis para montar o plano" com conselho sobre
   * `por_selo`, `vars` do selo e `default` do template — camadas que um pedido
   * pontual não tem. `{{selo}}` é pior ainda: sequestra a variável de selo e a
   * frase vira "não é um selo cadastrado".
   */
  it('{{...}} no nome é recusado falando de pedido avulso, não de variável que ninguém declarou', () => {
    try {
      templateDaEspec({ ...ESPEC, tarefa: { nome: 'Revisar {{cliente}}' } });
      expect.unreachable('deveria ter sido recusado');
    } catch (erro) {
      const frase = ehErroEsperado(erro) ? erro.frase : '';
      expect(frase).toContain('`nome`');
      expect(frase).toContain('não tem variáveis');
      expect(frase).not.toContain('por_selo do template');
    }
  });

  it('{{selo}} no nome não vira erro de selo não cadastrado', () => {
    expect(() => templateDaEspec({ ...ESPEC, tarefa: { nome: 'Pauta {{selo}}' } })).toThrow(
      /não tem variáveis/,
    );
  });

  it('{{...}} na descricao e no nome da lista também, e a frase diz qual campo', () => {
    expect(() =>
      templateDaEspec({ ...ESPEC, tarefa: { nome: 'Mãe', descricao: 'para {{cliente}}' } }),
    ).toThrow(/`descricao` da tarefa 'Mãe'/);
    expect(() =>
      templateDaEspec({
        ...ESPEC,
        destino: { tipo: 'folder', id: '123' },
        lista: 'Campanha {{mes}}',
      }),
    ).toThrow(/`lista` usa/);
  });
});

describe('a espec com selo consulta a grade', () => {
  it('assign_by_selo e vars.selo entram sozinhos, e as linhas casam', () => {
    const t = templateDaEspec({
      ...ESPEC,
      selo: 'logos',
      tarefa: {
        nome: 'Landing page',
        vence_em: '2026-11-20',
        subtarefas: [{ nome: 'Copy', vence_em_dias: -5 }],
      },
    });
    expect(t.assign_by_selo).toBe(true);
    expect(t.vars?.['selo']?.type).toBe('selo');

    // E com o cadastro de verdade deste repo, a linha `Copy` do `logos` casa.
    const { plano, selo } = montarPlano({ ambiente: ambienteDeTeste(), espec: t, selo: 'logos' });
    expect(selo).toBe('logos');
    const copy = plano.tasks[0]?.subtasks[0];
    expect(copy?.atribuicao?.linhas).toEqual(['Copy']);
    expect(copy?.assignees.length).toBeGreaterThan(0);
  });

  it('sem selo, nenhuma das duas chaves aparece — e ninguém é atribuído', () => {
    const t = templateDaEspec(ESPEC);
    expect(t.assign_by_selo).toBeUndefined();
    expect(t.vars).toBeUndefined();
    const { plano } = montarPlano({ ambiente: AMB, espec: t });
    expect(plano.tasks[0]?.atribuicao).toBeUndefined();
  });
});
