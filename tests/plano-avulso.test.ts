import { describe, expect, it } from 'vitest';
import type { Pessoa } from '../src/core/selos/schema.ts';
import { deIso, paraIso, toMs } from '../src/core/template/datas.ts';
import type { Template } from '../src/core/template/parse.ts';
import { buildPlan, LINHA_EXPLICITA, type TarefaDoPlano } from '../src/core/template/plano.ts';

/**
 * As chaves do avulso no `buildPlan` (fase 4c, tarefa 2): `descricao`,
 * `vence_em`, `vence_em_dias` e `responsaveis`.
 *
 * Os golden files **não** cobrem nada disto, e não é omissão: eles são o
 * `--dry-run` do `cucli`, e o Python não tem nenhuma destas chaves. O que eles
 * garantem aqui é o avesso — que nada disto mexeu no porte —, e essa garantia é
 * `tests/paridade.test.ts` com os 21 arquivos intactos.
 */
const START = deIso('2026-11-01');

const KEVIN: Pessoa = { id: 111, nome: 'Kevin' };
const EMILY: Pessoa = { id: 222, nome: 'Emily' };

const GRADE = { Copy: [KEVIN], Design: [EMILY] };

function planoDe(tasks: readonly Record<string, unknown>[], comGrade = true) {
  // `assign_by_selo: true` é o que o template efêmero do avulso põe quando a
  // chamada traz um selo — sem ele o `resolverFonte` devolve `undefined` e a
  // grade não é consultada, por mais que uma fonte seja passada.
  const template = {
    kind: 'list',
    list: { name: 'Pedido do cliente' },
    ...(comGrade ? { assign_by_selo: true } : {}),
    tasks,
  } as unknown as Template;
  return buildPlan({
    template,
    variaveis: {},
    start: START,
    ...(comGrade ? { fonte: { selo: 'logos', grade: GRADE } } : {}),
  });
}

const dia = (t: TarefaDoPlano): string | undefined =>
  typeof t.corpo['due_date'] === 'number' ? paraIso(doMs(t.corpo['due_date'])) : undefined;

const doMs = (ms: number) => {
  const d = new Date(ms);
  return { ano: d.getFullYear(), mes: d.getMonth() + 1, dia: d.getDate() };
};

describe('descricao', () => {
  it('vira corpo.description, e a chave em pt-BR não sobra no corpo', () => {
    const [t] = planoDe([{ name: 'Mãe', descricao: 'o que o cliente pediu' }]).tasks;
    expect(t?.corpo['description']).toBe('o que o cliente pediu');
    expect(t?.corpo).not.toHaveProperty('descricao');
  });

  it('tarefa sem descricao não ganha a chave', () => {
    const [t] = planoDe([{ name: 'Mãe' }]).tasks;
    expect(t?.corpo).not.toHaveProperty('description');
  });
});

describe('vence_em e vence_em_dias', () => {
  it('vence_em sai em MEIO-DIA LOCAL, como todo o resto (armadilha 4)', () => {
    const [t] = planoDe([{ name: 'Mãe', vence_em: '2026-11-14' }]).tasks;
    expect(t?.corpo['due_date']).toBe(toMs(deIso('2026-11-14')));
    expect(t?.corpo['due_date']).toBe(new Date(2026, 10, 14, 12, 0, 0, 0).getTime());
    expect(t?.corpo['due_date_time']).toBe(false);
    expect(t?.corpo).not.toHaveProperty('vence_em');
  });

  it('vence_em_dias conta do vencimento da MÃE, não do start', () => {
    const [t] = planoDe([
      {
        name: 'Mãe',
        vence_em: '2026-11-20',
        subtasks: [
          { name: 'Copy', vence_em_dias: -5 },
          { name: 'Design', vence_em_dias: -2 },
          { name: 'Postagem', vence_em_dias: 0 },
        ],
      },
    ]).tasks;

    expect(dia(t as TarefaDoPlano)).toBe('2026-11-20');
    expect((t as TarefaDoPlano).subtasks.map(dia)).toEqual(['2026-11-15', '2026-11-18', '2026-11-20']);
    expect((t as TarefaDoPlano).subtasks[0]?.corpo).not.toHaveProperty('vence_em_dias');
  });

  it('mãe sem vencimento vence no MAIS TARDIO dos descendentes, em qualquer nível', () => {
    const [t] = planoDe([
      {
        name: 'Mãe',
        subtasks: [
          { name: 'Copy', vence_em: '2026-11-10' },
          {
            name: 'Design',
            vence_em: '2026-11-12',
            // A neta é a mais tardia de todas: a derivação olha a árvore inteira,
            // não só o primeiro nível.
            subtasks: [{ name: 'Revisão', vence_em_dias: 9 }],
          },
        ],
      },
    ]).tasks;

    expect(dia(t as TarefaDoPlano)).toBe('2026-11-21');
    expect(dia((t as TarefaDoPlano).subtasks[1]?.subtasks[0] as TarefaDoPlano)).toBe('2026-11-21');
    expect((t as TarefaDoPlano).corpo['due_date_time']).toBe(false);
  });

  it('mãe sem vencimento e filhas sem vencimento: ninguém ganha due_date', () => {
    const [t] = planoDe([{ name: 'Mãe', subtasks: [{ name: 'Copy' }] }]).tasks;
    expect(t?.corpo).not.toHaveProperty('due_date');
    expect(t?.subtasks[0]?.corpo).not.toHaveProperty('due_date');
  });

  it('filha com vence_em_dias e mãe sem vencimento próprio é RECUSA que nomeia as duas', () => {
    expect(() =>
      planoDe([{ name: 'Pedido do cliente', subtasks: [{ name: 'Copy', vence_em_dias: -3 }] }]),
    ).toThrow(/'Copy'[\s\S]*'Pedido do cliente'/);
  });

  it('tarefa de topo com vence_em_dias é recusa que diz que não há mãe', () => {
    expect(() => planoDe([{ name: 'Copy', vence_em_dias: 3 }])).toThrow(/não há mãe/);
  });

  it('vence_em e vence_em_dias juntos é recusa, não precedência silenciosa', () => {
    expect(() => planoDe([{ name: 'Mãe', vence_em: '2026-11-20', vence_em_dias: 3 }])).toThrow(
      /'vence_em' e 'vence_em_dias' ao mesmo tempo/,
    );
  });

  it('as duas semânticas de vencimento na mesma tarefa é recusa', () => {
    expect(() => planoDe([{ name: 'Mãe', vence_em: '2026-11-20', due_in_days: 3 }])).toThrow(
      /mistura as duas semânticas/,
    );
  });

  it('data que não existe no calendário continua sendo recusa de data', () => {
    expect(() => planoDe([{ name: 'Mãe', vence_em: '14/11/2026' }])).toThrow(/AAAA-MM-DD/);
  });
});

describe('responsaveis explícito', () => {
  it('ganha da grade, e aparece no plano como a linha (explícito)', () => {
    const [t] = planoDe([{ name: 'Copy', responsaveis: [EMILY] }]).tasks;
    expect(t?.atribuicao?.linhas).toEqual([LINHA_EXPLICITA]);
    expect(t?.atribuicao?.pessoas).toEqual([EMILY]);
    expect(t?.assignees).toEqual([222]);
    // E a chave em pt-BR não vaza para o POST: quem leva os ids é `assignees`.
    expect(t?.corpo).not.toHaveProperty('responsaveis');
  });

  it('sem responsaveis, a grade do selo vale — e o casamento é por "contém"', () => {
    const { tasks } = planoDe([{ name: 'Copy Combo' }, { name: 'Redesign' }, { name: 'Briefing' }]);
    expect(tasks[0]?.atribuicao?.linhas).toEqual(['Copy']);
    expect(tasks[1]?.atribuicao?.linhas).toEqual(['Design']);
    // Nome que não casa linha nenhuma fica SEM responsável — e sem atribuição,
    // que é o que faz o plano poder listá-la como tal.
    expect(tasks[2]?.atribuicao).toBeUndefined();
    expect(tasks[2]?.assignees).toEqual([]);
  });

  it('responsaveis vazio cai na grade, em vez de atribuir ninguém em silêncio', () => {
    const [t] = planoDe([{ name: 'Copy', responsaveis: [] }]).tasks;
    expect(t?.atribuicao?.linhas).toEqual(['Copy']);
    expect(t?.assignees).toEqual([111]);
  });

  it('sem grade nenhuma, o explícito continua valendo', () => {
    const [t] = planoDe([{ name: 'Copy', responsaveis: [KEVIN] }], false).tasks;
    expect(t?.assignees).toEqual([111]);
  });
});
