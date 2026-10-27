import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { ambienteDeTeste } from './ajuda.ts';
import { lerSelos } from '../src/core/selos/arquivo.ts';
import type { Pessoa } from '../src/core/selos/schema.ts';
import { lerTemplate } from '../src/core/template/arquivo.ts';
import { deIso } from '../src/core/template/datas.ts';
import { buildPlan, type Plano, type TarefaDoPlano } from '../src/core/template/plano.ts';

/** O ambiente da suíte: a raiz deste repo, resolvida uma vez (▲1). */
const AMB = ambienteDeTeste();

/**
 * **O teste que decide o porte** (tarefa 2.6). Os 21 golden files de
 * `tests/golden/` saíram do `--dry-run` do `cucli` em 23/10/2026, antes de
 * existir uma linha de TypeScript; aqui o `buildPlan` em TS tem de reproduzi-los.
 *
 * A comparação é em **dois níveis** (▲1 do plano), e não por igualdade literal:
 * o golden traz `assignee_names` com as strings do `equipes.csv`
 * (`Gabriela Leal`), enquanto o v3 guarda `{id, nome, rotulo}` e resolve no
 * cadastro. Então:
 *
 * 1. o plano **sem** responsáveis tem de ser idêntico — estrutura, ordem,
 *    `due_date`/`start_date` em ms, `checklists`, `subtasks`, `custom_fields`,
 *    `statuses`;
 * 2. os responsáveis, pela projeção `id → rotulo`, têm de dar **exatamente** o
 *    `assignee_names` do golden, na mesma ordem.
 *
 * O `--start` é fixo em 2026-11-01 e o `TZ` é pinado em `America/Sao_Paulo`
 * (▲2) — em UTC toda data sai 3 h diferente e isto reprova com cara de bug de
 * cálculo.
 */

const START = deIso('2026-11-01');
const GOLDEN = join(import.meta.dirname, 'golden');

const SELOS = [
  { nome: 'RealPolitik', slug: 'realpolitik' },
  { nome: 'Logos', slug: 'logos' },
  { nome: 'Timeless', slug: 'timeless' },
  { nome: 'Psicologia', slug: 'psicologia' },
  { nome: 'Teste', slug: 'teste' },
] as const;

const COM_SELO = ['box-do-mes', 'conteudo-do-mes', 'posts-instagram', 'videos-youtube'] as const;

/** O rótulo de origem, que é o que o `assignee_names` do golden traz (▲1). */
const rotuloDe = (p: Pessoa) => p.rotulo ?? p.nome;

/** O plano em TS projetado na forma do `--dry-run`: corpo + as chaves de orquestração. */
function comoGolden(plano: Plano): Record<string, unknown> {
  const tarefa = (t: TarefaDoPlano): Record<string, unknown> => ({
    ...t.corpo,
    ...(t.atribuicao ? { assignee_names: t.atribuicao.pessoas.map(rotuloDe) } : {}),
    subtasks: t.subtasks.map(tarefa),
    checklists: t.checklists,
  });

  return {
    list: plano.list,
    ...(plano.custom_fields ? { custom_fields: plano.custom_fields } : {}),
    ...(plano.statuses ? { statuses: plano.statuses } : {}),
    tasks: plano.tasks.map(tarefa),
  };
}

/** Tira `assignee_names` de qualquer nível — é o nível 1 da paridade. */
function semResponsaveis(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(semResponsaveis);
  if (valor !== null && typeof valor === 'object') {
    const saida: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(valor)) {
      if (k === 'assignee_names') continue;
      saida[k] = semResponsaveis(v);
    }
    return saida;
  }
  return valor;
}

/** Os `assignee_names` na ordem em que aparecem, com o caminho de cada um. */
function responsaveis(valor: unknown, caminho = ''): readonly string[] {
  const achados: string[] = [];
  if (Array.isArray(valor)) {
    valor.forEach((v, i) => achados.push(...responsaveis(v, `${caminho}[${i}]`)));
  } else if (valor !== null && typeof valor === 'object') {
    for (const [k, v] of Object.entries(valor)) {
      if (k === 'assignee_names') {
        achados.push(`${caminho}: ${(v as string[]).join(', ')}`);
      } else {
        achados.push(...responsaveis(v, caminho ? `${caminho}.${k}` : k));
      }
    }
  }
  return achados;
}

function planoDe(slug: string, selo?: { nome: string; slug: string }): Plano {
  const { template } = lerTemplate(AMB, slug);
  const grade = selo ? lerSelos(AMB)[selo.slug]?.grade : undefined;
  return buildPlan({
    template,
    variaveis: selo ? { selo: selo.nome } : { numero: '12' },
    start: START,
    ...(selo && grade ? { fonte: { selo: selo.slug, grade } } : {}),
  });
}

const golden = (arquivo: string) => parse(readFileSync(join(GOLDEN, arquivo), 'utf8')) as unknown;

describe('paridade com o cucli (2.6)', () => {
  describe('nível 1: o plano sem responsáveis é idêntico', () => {
    it('sprint (o único sem selo)', () => {
      expect(semResponsaveis(comoGolden(planoDe('sprint')))).toEqual(semResponsaveis(golden('sprint.yaml')));
    });

    for (const slug of COM_SELO) {
      for (const selo of SELOS) {
        it(`${slug} × ${selo.nome}`, () => {
          const meu = comoGolden(planoDe(slug, selo));
          expect(semResponsaveis(meu)).toEqual(semResponsaveis(golden(`${slug}--${selo.slug}.yaml`)));
        });
      }
    }
  });

  describe('nível 2: a projeção id → rotulo reproduz o assignee_names', () => {
    for (const slug of COM_SELO) {
      for (const selo of SELOS) {
        it(`${slug} × ${selo.nome}`, () => {
          const meu = comoGolden(planoDe(slug, selo));
          expect(responsaveis(meu)).toEqual(responsaveis(golden(`${slug}--${selo.slug}.yaml`)));
        });
      }
    }

    it('sprint não atribui ninguém: é o único template sem assign_by_team', () => {
      expect(responsaveis(comoGolden(planoDe('sprint')))).toEqual([]);
      expect(responsaveis(golden('sprint.yaml'))).toEqual([]);
    });
  });

  describe('o que a paridade prova sobre as constantes do ▲6', () => {
    it('posts-instagram em nov/2026 são 30 tarefas mãe, não 31', () => {
      expect(planoDe('posts-instagram', SELOS[1]).tasks).toHaveLength(30);
    });

    it('videos-youtube em nov/2026 são 4 quintas, não 5', () => {
      const tasks = planoDe('videos-youtube', SELOS[1]).tasks;
      expect(tasks).toHaveLength(4);
      expect(tasks.map((t) => t.corpo['name'])).toEqual(['Video #1', 'Video #2', 'Video #3', 'Video #4']);
    });
  });

  describe('o que o golden NÃO podia mostrar, e o v3 acrescenta', () => {
    it('o plano diz qual linha do selo casou com qual tarefa (§4.3)', () => {
      const plano = planoDe('box-do-mes', SELOS[1]);
      const lp = plano.tasks[0];
      // "LP Box do Mês" não casa com linha nenhuma; as subtarefas, sim.
      expect(lp?.atribuicao).toBeUndefined();
      expect(lp?.subtasks[0]?.atribuicao?.linhas).toEqual(['Copy']);
      expect(lp?.subtasks[1]?.atribuicao?.linhas).toEqual(['Web']);
    });

    it('os assignees vão como id, que é o que a API recebe', () => {
      const plano = planoDe('videos-youtube', SELOS[1]);
      const roteiro = plano.tasks[0]?.subtasks[0];
      expect(roteiro?.corpo['name']).toBe('Roteiro');
      expect(roteiro?.assignees).toEqual(roteiro?.atribuicao?.pessoas.map((p) => p.id));
      expect(roteiro?.assignees.every((id) => Number.isInteger(id) && id > 0)).toBe(true);
    });

    it('o `file:` do assign_by_team é ignorado COM AVISO no plano (§5.2)', () => {
      const plano = planoDe('videos-youtube', SELOS[1]);
      expect(plano.avisos).toHaveLength(1);
      expect(plano.avisos[0]).toContain('equipes.csv');
      expect(plano.avisos[0]).toContain('não do CSV');
    });
  });
});
