import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { aplicarPlano } from '../src/core/aplicar.ts';
import { ehErroEsperado } from '../src/core/erros.ts';
import { custoDoPlano } from '../src/core/plano/custo.ts';
import { exigirDestinoPermitido, parsearDestino } from '../src/core/plano/destino.ts';
import { enumerarNos } from '../src/core/plano/node_id.ts';
import { abrirExecucao } from '../src/core/registro.ts';
import { lerSelos } from '../src/core/selos/arquivo.ts';
import { lerTemplate } from '../src/core/template/arquivo.ts';
import { deIso } from '../src/core/template/datas.ts';
import { buildPlan, type Plano } from '../src/core/template/plano.ts';
import { ambienteDeTeste, bancoDeTeste } from './ajuda.ts';
import { clienteFalso } from './ajuda-clickup.ts';

/**
 * O destino `list:<id>` da fase 4c: escrever numa lista que **já existe**.
 *
 * As duas asserções que decidem: o `POST` que cria a lista e o `PUT` dos status
 * **não são emitidos** (a lista é de outra pessoa, e sobrescrever os status dela
 * a partir de um pedido pontual é mexer no trabalho dela), e a allowlist é
 * **literal** — `space:X` liberado não autoriza `list:Y` dentro de `X`.
 */
const AMB = ambienteDeTeste();
const LISTA = '901234567';

function plano(slug = 'sprint'): Plano {
  const { template } = lerTemplate(AMB, slug);
  const temSelo = template.assign_by_team !== undefined || template.assign_by_selo === true;
  const grade = lerSelos(AMB)['logos']?.grade;
  return buildPlan({
    template,
    variaveis: temSelo ? { selo: 'Logos' } : { numero: '12' },
    start: deIso('2026-11-01'),
    ...(temSelo && grade ? { fonte: { selo: 'logos', grade } } : {}),
  });
}

describe('parsearDestino com list:', () => {
  it('aceita list:<id> ao lado de space: e folder:', () => {
    expect(parsearDestino(`list:${LISTA}`)).toEqual({ tipo: 'list', id: LISTA });
    expect(parsearDestino('space:90177957205').tipo).toBe('space');
  });

  it('a recusa de forma cita as três formas e a diferença entre elas', () => {
    try {
      parsearDestino('lista:123');
      expect.unreachable('deveria ter sido recusado');
    } catch (erro) {
      expect(ehErroEsperado(erro)).toBe(true);
      const frase = ehErroEsperado(erro) ? erro.frase : '';
      expect(frase).toContain('list:<id>');
      expect(frase).toContain('já existe');
    }
  });
});

describe('a allowlist é literal: list não herda de space', () => {
  it('recusa list:Y com só space:X liberado, DIZENDO o que está liberado', () => {
    const amb = ambienteDeTeste({ escopoDeEscrita: [{ tipo: 'space', id: '90177957205' }] });
    try {
      exigirDestinoPermitido(amb, `list:${LISTA}`);
      expect.unreachable('deveria ter sido recusado');
    } catch (erro) {
      expect(ehErroEsperado(erro)).toBe(true);
      const frase = ehErroEsperado(erro) ? erro.frase : '';
      expect(frase).toContain(`list:${LISTA} não é permitido`);
      expect(frase).toContain('space:90177957205');
      expect(frase).toContain('CLICKUP_WRITE_SCOPE');
    }
  });

  it('libera quando a própria lista está na allowlist', () => {
    const amb = ambienteDeTeste({ escopoDeEscrita: [{ tipo: 'list', id: LISTA }] });
    expect(exigirDestinoPermitido(amb, `list:${LISTA}`)).toEqual({ tipo: 'list', id: LISTA });
  });
});

describe('o custo e os nós não contam a lista que já existe', () => {
  it('detalhe.lista e detalhe.statuses vão a zero', () => {
    const p = plano();
    const normal = custoDoPlano(p);
    const naLista = custoDoPlano(p, undefined, true);

    expect(normal.detalhe.lista).toBe(1);
    expect(naLista.detalhe.lista).toBe(0);
    expect(naLista.detalhe.statuses).toBe(0);
    expect(naLista.requisicoes).toBe(normal.requisicoes - normal.detalhe.lista - normal.detalhe.statuses);
  });

  it('enumerarNos não emite o nó da lista nem o dos statuses', () => {
    const p = plano();
    const ids = enumerarNos(p, true).map((n) => n.nodeId);
    expect(ids).not.toContain('list');
    expect(ids).not.toContain('list/statuses');
    // O `sprint` não tem campos personalizados: sem o nó da lista, o primeiro
    // nó passa a ser a primeira tarefa.
    expect(ids[0]).toBe('task[0]');
    // E o total casa com o custo, que é o que `status_execucao` mostra.
    expect(ids.length).toBe(custoDoPlano(p, undefined, true).requisicoes);
  });
});

describe('aplicarPlano com destino list:<id>', () => {
  let banco: ReturnType<typeof bancoDeTeste>;
  let db: DatabaseSync;

  beforeEach(() => {
    banco = bancoDeTeste();
    db = banco.db;
  });
  afterEach(() => banco.fechar());

  const registro = () =>
    abrirExecucao(db, {
      template: 'sprint',
      templateSha: 'a'.repeat(64),
      selo: '(sem selo)',
      vars: '{}',
      planHash: 'b'.repeat(64),
      destino: `list:${LISTA}`,
      dryRun: false,
      tokenFp: 'pk_…abc',
    });

  it('não cria lista, não põe status, e o listaId é o do destino', async () => {
    const cliente = clienteFalso({ id: 'novo', fields: [] });
    const r = await aplicarPlano({
      cliente,
      plano: plano(),
      destino: { tipo: 'list', id: LISTA },
      registro: registro(),
    });

    expect(r.listaId).toBe(LISTA);
    expect(r.status).toBe('concluida');

    // Nenhum POST de criação de lista, em nenhum dos três tipos de destino.
    expect(cliente.caminhos.filter((c) => c.endsWith('/list'))).toEqual([]);
    // Nenhum PUT de statuses: ele iria para `/list/<id>` exato.
    expect(cliente.caminhos).not.toContain(`/list/${LISTA}`);
    // E as tarefas foram para a lista do destino.
    expect(cliente.caminhos).toContain(`/list/${LISTA}/task`);
  });

  it('o registro não guarda nó de lista, e a contagem de escritas casa', async () => {
    const cliente = clienteFalso({ id: 'novo', fields: [] });
    const reg = registro();
    const r = await aplicarPlano({
      cliente,
      plano: plano(),
      destino: { tipo: 'list', id: LISTA },
      registro: reg,
    });

    const nos = db
      .prepare('SELECT node_id FROM execucao_itens WHERE execucao_id = ? ORDER BY seq')
      .all(reg.execucaoId) as unknown as { node_id: string }[];

    expect(nos.map((n) => n.node_id)).not.toContain('list');
    expect(r.criados).toBe(enumerarNos(plano(), true).length);
  });

  it('com space: o POST de criação da lista continua acontecendo', async () => {
    const cliente = clienteFalso({ id: 'novo', fields: [] });
    await aplicarPlano({
      cliente,
      plano: plano(),
      destino: { tipo: 'space', id: '90177957205' },
      registro: registro(),
    });
    expect(cliente.caminhos[0]).toBe('/space/90177957205/list');
  });
});
