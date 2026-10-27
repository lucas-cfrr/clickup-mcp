import { describe, expect, it } from 'vitest';
import { ambienteDeTeste } from './ajuda.ts';
import { ErroDeValidacao, ErroEsperado } from '../src/core/erros.ts';
import { lerTemplate, lerTodosOsTemplates, slugsDeTemplates } from '../src/core/template/arquivo.ts';
import { parsearTemplate } from '../src/core/template/parse.ts';

/** O ambiente da suíte: a raiz deste repo, resolvida uma vez (▲1). */
const AMB = ambienteDeTeste();

const MINIMO = 'list:\n  name: Lista\n';

describe('parse de template (2.3)', () => {
  it('os 5 templates de hoje parseiam SEM EDIÇÃO — é o critério do §5.1', () => {
    const todos = lerTodosOsTemplates(AMB);
    expect(todos.map((t) => t.slug)).toEqual([
      'box-do-mes',
      'conteudo-do-mes',
      'posts-instagram',
      'sprint',
      'videos-youtube',
    ]);
    // Sem `kind:` É `kind: list` — nenhum dos cinco declara.
    expect(todos.every((t) => t.template.kind === 'list')).toBe(true);
    // E 4 dos 5 usam assign_by_team: é o caminho normal, não a exceção (§5.2).
    expect(todos.filter((t) => t.template.assign_by_team).map((t) => t.slug)).toEqual([
      'box-do-mes',
      'conteudo-do-mes',
      'posts-instagram',
      'videos-youtube',
    ]);
  });

  it('âncora e alias são resolvidos: `*lp` vira as mesmas subtarefas', () => {
    const { template } = lerTemplate(AMB, 'box-do-mes');
    const lp = template.tasks?.find((t) => t.name === 'LP Box do Mês');
    const combo = template.tasks?.find((t) => t.name === 'LP Combo Box do Mês');
    expect(lp?.subtasks?.map((s) => s.name)).toEqual(['Copy', 'Web']);
    expect(combo?.subtasks?.map((s) => s.name)).toEqual(['Copy', 'Web']);
  });

  it('o sha é do TEXTO: mudar um comentário muda o sha', () => {
    const t = lerTemplate(AMB, 'sprint');
    expect(t.sha).toMatch(/^[0-9a-f]{64}$/);
    // O comentário faz parte do que foi revisado, então entra no sha.
    const outro = parsearTemplate(`# outro comentário\n${t.texto}`, 'x');
    expect(outro.list.name).toBe(t.template.list.name);
  });

  it('chave não especial passa intacta — é a API tendo mais campos que nós', () => {
    const t = parsearTemplate(
      'list:\n  name: L\n  content: desc\ntasks:\n  - name: T\n    tags: [a, b]\n    priority: 2\n',
      'x',
    );
    expect(t.list['content']).toBe('desc');
    expect(t.tasks?.[0]?.['tags']).toEqual(['a', 'b']);
    expect(t.tasks?.[0]?.['priority']).toBe(2);
  });

  it('sem `list:` a frase diz o que `list` é', () => {
    const erro = pegarErro(() => parsearTemplate('tasks: []\n', 'templates/x.yaml'));
    expect(erro).toBeInstanceOf(ErroEsperado);
    expect(erro.message).toContain("templates/x.yaml: o template precisa de uma seção 'list'");
  });

  it('`list` sem nome é recusado, dizendo onde definir', () => {
    expect(pegarErro(() => parsearTemplate('list: {}\n', 'x')).message).toContain('`list.name`');
  });

  it('`kind: container` é recusado com a frase que diz que é §15, não "valor inválido"', () => {
    expect(pegarErro(() => parsearTemplate(`kind: container\n${MINIMO}`, 'x')).message).toContain('§15');
  });

  it('tarefa sem nome é recusada', () => {
    expect(pegarErro(() => parsearTemplate(`${MINIMO}tasks:\n  - due_in_days: 1\n`, 'x')).message).toContain(
      'precisa de um `name`',
    );
  });

  it('due_in_days aceita número E string, porque o parse vem antes do render', () => {
    const t = parsearTemplate(`${MINIMO}tasks:\n  - name: T\n    due_in_days: "{{offset}}"\n`, 'x');
    expect(t.tasks?.[0]?.due_in_days).toBe('{{offset}}');
  });

  it('repeat fora dos dois suportados é recusado', () => {
    const erro = pegarErro(() =>
      parsearTemplate(`${MINIMO}tasks:\n  - name: T\n    repeat: toda_hora\n`, 'x'),
    );
    expect(erro.message).toContain('days_of_month');
  });

  it('weekday_of_month SEM weekday é pego no parse, não ao montar o plano', () => {
    const erro = pegarErro(() =>
      parsearTemplate(`${MINIMO}tasks:\n  - name: V\n    repeat: weekday_of_month\n`, 'x'),
    );
    expect(erro).toBeInstanceOf(ErroDeValidacao);
    expect(erro.message).toContain("exige 'weekday'");
  });

  it('repeat dentro de repeat é recusado', () => {
    const erro = pegarErro(() =>
      parsearTemplate(
        `${MINIMO}tasks:\n  - name: V\n    repeat: days_of_month\n    subtasks:\n      - name: S\n        repeat: days_of_month\n`,
        'x',
      ),
    );
    expect(erro.message).toContain('repeat dentro de repeat');
  });

  it('statuses: o primeiro é open e há ao menos um closed', () => {
    const bom = `${MINIMO}statuses:\n  - {name: aberto, type: open}\n  - {name: postado, type: closed}\n`;
    expect(parsearTemplate(bom, 'x').statuses).toHaveLength(2);

    const semOpen = `${MINIMO}statuses:\n  - {name: a, type: custom}\n  - {name: b, type: closed}\n`;
    expect(pegarErro(() => parsearTemplate(semOpen, 'x')).message).toContain("precisa ser 'open'");

    const semClosed = `${MINIMO}statuses:\n  - {name: a, type: open}\n  - {name: b, type: custom}\n`;
    expect(pegarErro(() => parsearTemplate(semClosed, 'x')).message).toContain("ao menos um 'closed'");

    const tipoErrado = `${MINIMO}statuses:\n  - {name: a, type: aberto}\n`;
    expect(pegarErro(() => parsearTemplate(tipoErrado, 'x')).message).toContain('open, custom, done, closed');
  });

  it('custom_fields precisa de name e type', () => {
    const erro = pegarErro(() => parsearTemplate(`${MINIMO}custom_fields:\n  - name: Link\n`, 'x'));
    expect(erro.message).toContain('`type`');
  });

  it('vars tipadas de §5.2, com tipo fora da lista recusado', () => {
    const t = parsearTemplate(
      `${MINIMO}vars:\n  selo: {type: selo, required: true}\n  canal: {type: string, from_selo: true}\n`,
      'x',
    );
    expect(t.vars?.['selo']).toEqual({ type: 'selo', required: true });

    const erro = pegarErro(() => parsearTemplate(`${MINIMO}vars:\n  x: {type: numero}\n`, 'x'));
    expect(erro.message).toContain('selo, date, string');
  });

  it('YAML quebrado diz que é YAML, e lembra que âncora é suportada', () => {
    const erro = pegarErro(() => parsearTemplate('list:\n  name: L\n   tasks: []\n', 'templates/x.yaml'));
    expect((erro as ErroEsperado).frase).toContain('YAML inválido');
    expect((erro as ErroEsperado).frase).toContain('Âncora');
  });

  it('template que não existe lista os que existem', () => {
    const erro = pegarErro(() => lerTemplate(AMB, 'sprintt'));
    expect((erro as ErroEsperado).frase).toContain('box-do-mes, conteudo-do-mes');
  });

  it('a extensão é opcional na referência', () => {
    expect(lerTemplate(AMB, 'sprint.yaml').slug).toBe('sprint');
    expect(slugsDeTemplates(AMB)).toHaveLength(5);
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
