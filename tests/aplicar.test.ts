import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aplicarPlano } from '../src/core/aplicar.ts';
import { ErroDoClickUp } from '../src/core/clickup/client.ts';
import { ErroEsperado } from '../src/core/erros.ts';
import { enumerarNos, noDaTarefa } from '../src/core/plano/node_id.ts';
import { abrirExecucao, type Registro } from '../src/core/registro.ts';
import { lerSelos } from '../src/core/selos/arquivo.ts';
import { lerTemplate } from '../src/core/template/arquivo.ts';
import { deIso } from '../src/core/template/datas.ts';
import { buildPlan, type Plano } from '../src/core/template/plano.ts';
import { ambienteDeTeste, bancoDeTeste } from './ajuda.ts';
import { clienteFalso, type ClienteFalso } from './ajuda-clickup.ts';

/** O ambiente da suíte: a raiz deste repo, resolvida uma vez (▲1). */
const AMB = ambienteDeTeste();

function plano(slug: string, inicio = '2026-11-01', selo = 'logos'): Plano {
  const { template } = lerTemplate(AMB, slug);
  const grade = lerSelos(AMB)[selo]?.grade;
  const temSelo = template.assign_by_team !== undefined || template.assign_by_selo === true;
  return buildPlan({
    template,
    variaveis: temSelo ? { selo: lerSelos(AMB)[selo]?.nome ?? selo } : { numero: '12' },
    start: deIso(inicio),
    ...(temSelo && grade ? { fonte: { selo, grade } } : {}),
  });
}

describe('node_id (3b.1)', () => {
  it('é estável entre dois buildPlan do mesmo plano', () => {
    const a = enumerarNos(plano('videos-youtube')).map((n) => n.nodeId);
    const b = enumerarNos(plano('videos-youtube')).map((n) => n.nodeId);
    expect(a).toEqual(b);
  });

  it('é posicional, e por isso não colide com as âncoras do box-do-mes', () => {
    // `*lp` repete subtarefas com o MESMO nome em tarefas diferentes: com id por
    // nome, a retomada confundiria `LP Box do Mês/Copy` com `LP Combo/Copy`.
    const nos = enumerarNos(plano('box-do-mes')).map((n) => n.nodeId);
    expect(new Set(nos).size).toBe(nos.length);

    const rotulos = enumerarNos(plano('box-do-mes')).map((n) => n.rotulo);
    expect(rotulos.filter((r) => r === 'Copy').length).toBeGreaterThan(1);
  });

  it('a forma é a do §8.5, e a ordem é a de criação (nível a nível)', () => {
    const nos = enumerarNos(plano('videos-youtube'));
    expect(nos[0]?.nodeId).toBe('list');
    expect(nos.map((n) => n.nodeId).slice(1, 4)).toEqual(['list/fields', 'list/field[0]', 'task[0]']);
    // As 4 tarefas de topo vêm ANTES de qualquer subtarefa.
    const soTarefas = nos.filter((n) => n.tipo === 'tarefa').map((n) => n.nodeId);
    expect(soTarefas.slice(0, 4)).toEqual(['task[0]', 'task[1]', 'task[2]', 'task[3]']);
    expect(soTarefas[4]).toBe('task[0]/sub[0]');
    expect(noDaTarefa([2, 1])).toBe('task[2]/sub[1]');
  });

  it('enumera um nó por escrita, e o total casa com o custo', () => {
    // 23 requisições do videos-youtube em nov/2026, menos a conferência de
    // campos, que é leitura e tem nó só para aparecer no registro.
    expect(enumerarNos(plano('videos-youtube'))).toHaveLength(23);
  });
});

describe('aplicar (3b.2) e registro (3b.3)', () => {
  let db: DatabaseSync;
  let fechar: () => void;

  beforeEach(() => {
    const t = bancoDeTeste();
    db = t.db;
    fechar = t.fechar;
  });

  afterEach(() => fechar());

  const registro = (): Registro =>
    abrirExecucao(db, {
      template: 'videos-youtube',
      templateSha: 'a'.repeat(64),
      selo: 'logos',
      vars: '{}',
      planHash: 'b'.repeat(64),
      destino: 'space:90177957205',
      dryRun: false,
      tokenFp: 'pk_…abc123def456',
    });

  /**
   * Cliente que responde a tudo com um id novo. O GET de conferência de campos e
   * o POST de criação batem no MESMO caminho (`/list/{id}/field`), então o falso
   * distingue pelo verbo — como o de verdade.
   */
  function clienteOk(camposExistentes: readonly unknown[] = []): ClienteFalso {
    let n = 0;
    return clienteFalso((caminho, metodo) => {
      if (caminho.endsWith('/field') && metodo === 'GET') return { fields: camposExistentes };
      // O envelope de VERDADE: o ClickUp responde {checklist:{id}} aqui.
      if (caminho.endsWith('/checklist')) return { checklist: { id: 'cl1' } };
      if (caminho.includes('/checklist_item')) return { id: 'it1' };
      n += 1;
      return { id: `id${n}` };
    });
  }

  const destino = { tipo: 'space' as const, id: '90177957205' };

  it('cria na ordem do apply_plan: lista, status, campos, tarefas nível a nível', async () => {
    const cliente = clienteOk();
    const r = await aplicarPlano({ cliente, plano: plano('posts-instagram'), destino, registro: registro() });

    expect(r.status).toBe('concluida');
    const caminhos = cliente.caminhos;
    expect(caminhos[0]).toBe('/space/90177957205/list');
    // O PUT de status vem ANTES de qualquer tarefa: é o que faz as 120 nascerem
    // no primeiro status `open` em vez de no herdado.
    expect(caminhos[1]).toMatch(/^\/list\/id1$/);
    expect(caminhos[2]).toBe('/list/id1/field');
    expect(caminhos.filter((c) => c.endsWith('/task'))).toHaveLength(120);
    expect(caminhos.indexOf('/list/id1/task')).toBeGreaterThan(caminhos.indexOf('/list/id1'));
  });

  it('o registro ganha uma linha por escrita, com node_id e clickup_id', async () => {
    const reg = registro();
    await aplicarPlano({ cliente: clienteOk(), plano: plano('sprint'), destino, registro: reg });

    const itens = db
      .prepare(
        'SELECT node_id, verbo, estado, clickup_id FROM execucao_itens WHERE execucao_id = ? ORDER BY seq',
      )
      .all(reg.execucaoId) as unknown as {
      node_id: string;
      verbo: string;
      estado: string;
      clickup_id: string | null;
    }[];

    expect(itens[0]).toMatchObject({ node_id: 'list', verbo: 'POST', estado: 'ok' });
    expect(itens.every((i) => i.estado === 'ok')).toBe(true);
    expect(itens.filter((i) => i.node_id.startsWith('task')).length).toBeGreaterThan(0);
    // 8 requisições de custo = 8 itens de escrita.
    expect(itens).toHaveLength(8);

    const execucao = db
      .prepare('SELECT status, requisicoes FROM execucoes WHERE id = ?')
      .get(reg.execucaoId) as unknown as {
      status: string;
      requisicoes: number;
    };
    expect(execucao).toEqual({ status: 'concluida', requisicoes: 8 });
  });

  it('a subtarefa vai com `parent`, e os responsáveis como id', async () => {
    const cliente = clienteOk();
    await aplicarPlano({ cliente, plano: plano('videos-youtube'), destino, registro: registro() });

    const corpos = cliente.corpos as Record<string, unknown>[];
    const subtarefa = corpos.find((c) => c['name'] === 'Roteiro');
    expect(subtarefa?.['parent']).toBeDefined();
    expect(subtarefa?.['assignees']).toEqual([101373735]); // Beatriz Lopes
  });

  it('campo já visível na lista é REUSADO, não duplicado', async () => {
    const cliente = clienteOk([{ id: 'f1', name: 'link de ENTREGA', type: 'url' }]);
    await aplicarPlano({ cliente, plano: plano('videos-youtube'), destino, registro: registro() });

    // Casa por nome normalizado: 'Link de Entrega' ~ 'link de ENTREGA'.
    expect(cliente.caminhos.filter((c) => c === '/list/id1/field')).toHaveLength(1); // só o GET
  });

  it('campo existente com OUTRO tipo é recusado, porque a API não troca tipo', async () => {
    const cliente = clienteOk([{ id: 'f1', name: 'Link de Entrega', type: 'short_text' }]);
    const erro = await pegarErro(() =>
      aplicarPlano({ cliente, plano: plano('videos-youtube'), destino, registro: registro() }),
    );
    expect(erro).toBeInstanceOf(ErroEsperado);
    expect(erro.message).toContain('já existe na lista como short_text');
  });

  it('campo existente sem um rótulo é recusado, com o rótulo que falta', async () => {
    const cliente = clienteOk([
      { id: 'f1', name: 'Link de Entrega', type: 'url' },
      { id: 'f2', name: 'Formato', type: 'labels', type_config: { options: [{ label: 'Reel' }] } },
    ]);
    const erro = await pegarErro(() =>
      aplicarPlano({ cliente, plano: plano('posts-instagram'), destino, registro: registro() }),
    );
    expect(erro.message).toContain('sem os rótulos: Carrossel, Estático');
  });

  it('POST que falha por 5xx vira INCERTO, não erro (§8.8)', async () => {
    const reg = registro();
    let primeira = true;
    const cliente = clienteFalso(() => ({ id: 'id1' }));
    const comFalha = {
      ...cliente,
      post: async <T>(caminho: string, corpo?: unknown) => {
        if (caminho.endsWith('/task') && primeira) {
          primeira = false;
          throw new ErroDoClickUp('o ClickUp respondeu 502', undefined, { status: 502 });
        }
        return cliente.post<T>(caminho, corpo);
      },
    };

    const r = await aplicarPlano({
      cliente: comFalha,
      plano: plano('conteudo-do-mes'),
      destino,
      registro: reg,
    });

    expect(r.incertos).toBe(1);
    expect(r.status).toBe('parcial');
    const incertos = reg.nosIncertos();
    expect(incertos).toEqual(['task[0]']);
  });

  it('POST que falha por 4xx vira ERRO: um 4xx é recusa, nada foi criado', async () => {
    const reg = registro();
    const base = clienteFalso(() => ({ id: 'id1' }));
    const cliente = {
      ...base,
      post: async <T>(caminho: string, corpo?: unknown) => {
        if (caminho.endsWith('/task')) throw new ErroDoClickUp('400', undefined, { status: 400 });
        return base.post<T>(caminho, corpo);
      },
    };

    const r = await aplicarPlano({ cliente, plano: plano('conteudo-do-mes'), destino, registro: reg });
    expect(r.incertos).toBe(0);
    expect(r.erros).toBeGreaterThan(0);
    expect(reg.nosIncertos()).toEqual([]);
  });

  it('rede caída num POST é INCERTO: a requisição pode ter chegado', async () => {
    const reg = registro();
    const base = clienteFalso(() => ({ id: 'id1' }));
    const cliente = {
      ...base,
      post: async <T>(caminho: string, corpo?: unknown) => {
        if (caminho.endsWith('/task')) throw new ErroDoClickUp('sem rede', undefined, { deRede: true });
        return base.post<T>(caminho, corpo);
      },
    };

    await aplicarPlano({ cliente, plano: plano('conteudo-do-mes'), destino, registro: reg });
    expect(reg.nosIncertos().length).toBeGreaterThan(0);
  });

  it('o REGISTRO é gravado inclusive em falha parcial, com os ids criados', async () => {
    const reg = registro();
    const base = clienteFalso(() => ({ id: 'id1' }));
    let tarefas = 0;
    const cliente = {
      ...base,
      post: async <T>(caminho: string, corpo?: unknown) => {
        if (caminho.endsWith('/task')) {
          tarefas += 1;
          if (tarefas === 2) throw new ErroDoClickUp('500', undefined, { status: 500 });
        }
        return base.post<T>(caminho, corpo);
      },
    };

    const r = await aplicarPlano({ cliente, plano: plano('conteudo-do-mes'), destino, registro: reg });

    expect(r.status).toBe('parcial');
    const comId = db
      .prepare('SELECT COUNT(*) AS n FROM execucao_itens WHERE execucao_id = ? AND clickup_id IS NOT NULL')
      .get(reg.execucaoId) as unknown as { n: number };
    expect(comId.n).toBeGreaterThan(0);
    expect(
      (
        db.prepare('SELECT status FROM execucoes WHERE id = ?').get(reg.execucaoId) as unknown as {
          status: string;
        }
      ).status,
    ).toBe('parcial');
  });

  it('sem a lista criada, nada mais é tentado', async () => {
    const reg = registro();
    const base = clienteFalso(() => ({ id: 'id1' }));
    const cliente = {
      ...base,
      post: async <T>(caminho: string, corpo?: unknown) => {
        if (caminho.endsWith('/list')) throw new ErroDoClickUp('403', undefined, { status: 403 });
        return base.post<T>(caminho, corpo);
      },
    };

    const r = await aplicarPlano({ cliente, plano: plano('sprint'), destino, registro: reg });
    expect(r).toMatchObject({ listaId: undefined, status: 'falhou', criados: 0 });
    expect(cliente.caminhos.filter((c) => c.includes('/task'))).toEqual([]);
  });

  it('nó que já tem clickup_id é PULADO — é o primitivo da retomada', async () => {
    const reg = registro();
    await aplicarPlano({ cliente: clienteOk(), plano: plano('sprint'), destino, registro: reg });

    // Rodar de novo com o mesmo registro: tudo já tem id, nada é recriado.
    const segundo = clienteOk();
    const r = await aplicarPlano({ cliente: segundo, plano: plano('sprint'), destino, registro: reg });

    expect(segundo.requisicoes()).toBe(0);
    expect(r.criados).toBe(0);
    expect(r.status).toBe('concluida');
  });

  it('o semáforo limita as requisições em voo (§8.3)', async () => {
    let emVoo = 0;
    let maximo = 0;
    const base = clienteFalso(() => ({ id: 'id1' }));
    const cliente = {
      ...base,
      post: async <T>(caminho: string, corpo?: unknown) => {
        emVoo += 1;
        maximo = Math.max(maximo, emVoo);
        await new Promise((r) => setTimeout(r, 1));
        emVoo -= 1;
        return base.post<T>(caminho, corpo);
      },
    };

    await aplicarPlano({
      cliente,
      plano: plano('posts-instagram'),
      destino,
      registro: registro(),
      trabalhadores: 8,
      // Acima de ~3 em voo a concorrência não compra nada: o teto é por minuto.
      fichas: () => 3,
    });

    expect(maximo).toBeLessThanOrEqual(3);
  });
});

async function pegarErro(f: () => Promise<unknown>): Promise<Error> {
  try {
    await f();
  } catch (e) {
    return e as Error;
  }
  throw new Error('esperava um erro, e não houve nenhum');
}
