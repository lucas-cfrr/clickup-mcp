import { describe, expect, it } from 'vitest';
import { ambienteDeTeste } from './ajuda.ts';
import { limparCacheDaArvore, lerArvore } from '../src/core/clickup/arvore.ts';
import { comoDuracao, custoDoPlano } from '../src/core/plano/custo.ts';
import { exigirDestinoPermitido, parsearDestino } from '../src/core/plano/destino.ts';
import { canonico, planHash } from '../src/core/plano/hash.ts';
import { enumerarNos } from '../src/core/plano/node_id.ts';
import { ErroEsperado } from '../src/core/erros.ts';
import { lerSelos } from '../src/core/selos/arquivo.ts';
import { lerTemplate } from '../src/core/template/arquivo.ts';
import { deIso } from '../src/core/template/datas.ts';
import { buildPlan, type Plano, type TarefaDoPlano } from '../src/core/template/plano.ts';
import { identificarHost } from '../src/lib/host.ts';
import { planejar, textoDePlanejar } from '../src/mcp/tools/templates.ts';
import { clienteFalso, relogioFalso } from './ajuda-clickup.ts';

/** O ambiente da suíte: a raiz deste repo, resolvida uma vez (▲1). */
const AMB = ambienteDeTeste();

function plano(slug: string, inicio: string, selo = 'logos'): Plano {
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

/**
 * **O simulador de chamadas**: percorre o plano e faz, num cliente falso,
 * exatamente a sequência que o `aplicar` da 3b vai fazer — a mesma ordem do
 * `apply_plan` do Python. É o que permite cumprir o critério do ▲6 **agora**: a
 * conta de `custoDoPlano` tem de bater com o **número de chamadas que o cliente
 * falso recebeu**, e não com uma constante.
 *
 * Ele vive no teste de propósito. Quando a 3b.2 implementar o `aplicar` de
 * verdade, esta função passa a ser a especificação contra a qual ele é conferido.
 */
async function simularChamadas(p: Plano): Promise<number> {
  const cliente = clienteFalso((caminho) =>
    caminho.includes('/field') && !caminho.endsWith('/field')
      ? { field: { id: 'f1' } }
      : caminho.endsWith('/field')
        ? { fields: [] }
        : caminho.includes('/checklist')
          ? { checklist: { id: 'c1' } }
          : { id: 'x1' },
  );

  // 1 — a lista.
  await cliente.post('/folder/1/list', p.list);

  // 2 — os status, num PUT só, ANTES das tarefas (§8.10).
  if (p.statuses && p.statuses.length > 0) await cliente.put('/list/x1', { override_statuses: true });

  // 3 — os campos: UMA conferência, e um POST por campo a criar.
  if (p.custom_fields && p.custom_fields.length > 0) {
    await cliente.get('/list/x1/field');
    for (const campo of p.custom_fields) await cliente.post('/list/x1/field', campo);
  }

  // 4 — as tarefas, nível a nível, com checklist e item depois de cada uma.
  const criar = async (tarefas: readonly TarefaDoPlano[]): Promise<void> => {
    for (const t of tarefas) {
      await cliente.post('/list/x1/task', t.corpo);
      for (const c of t.checklists) {
        await cliente.post('/task/x1/checklist', c);
        for (const item of (c as { items?: unknown[] }).items ?? []) {
          await cliente.post('/checklist/c1/checklist_item', item);
        }
      }
      await criar(t.subtasks);
    }
  };
  await criar(p.tasks);

  return cliente.requisicoes();
}

describe('custo do plano (3a.4)', () => {
  const TEMPLATES = ['sprint', 'conteudo-do-mes', 'box-do-mes', 'videos-youtube', 'posts-instagram'] as const;

  // Três meses de propósito (▲6): fevereiro, um de 30 e um de 31 dias. É aí que
  // uma fórmula errada passaria desapercebida num mês só.
  const MESES = [
    { nome: 'fevereiro de 2027 (28 dias)', inicio: '2027-02-01' },
    { nome: 'novembro de 2026 (30 dias)', inicio: '2026-11-01' },
    { nome: 'janeiro de 2027 (31 dias)', inicio: '2027-01-01' },
  ] as const;

  for (const mes of MESES) {
    for (const slug of TEMPLATES) {
      it(`${slug} em ${mes.nome}: a conta bate com as chamadas do cliente falso`, async () => {
        const p = plano(slug, mes.inicio);
        const custo = custoDoPlano(p);
        expect(custo.requisicoes).toBe(await simularChamadas(p));
      });
    }
  }

  it('os números de nov/2026 são os do README dos goldens (▲6)', () => {
    const req = (slug: string) => custoDoPlano(plano(slug, '2026-11-01')).requisicoes;
    expect(req('sprint')).toBe(8);
    expect(req('conteudo-do-mes')).toBe(13);
    expect(req('box-do-mes')).toBe(21);
    // 23 e 125, NÃO os ~28 e ~129 do §8.1: nov/2026 tem 4 quintas e 30 dias.
    expect(req('videos-youtube')).toBe(23);
    expect(req('posts-instagram')).toBe(125);
  });

  /**
   * "Requisições previstas" tem **dois** cálculos no produto: `custoDoPlano`, que
   * o `planejar` e o `aplicar` imprimem, e `enumerarNos().length`, que o
   * `status_execucao` usa como denominador do progresso. Eles coincidem por
   * construção — e nada afirmava isso.
   *
   * Sem esta guarda, acrescentar uma escrita a um só dos dois faz a barra de
   * progresso mentir em silêncio: `status_execucao` passa a dizer 124/125 para
   * sempre, ou a dar por concluída uma execução que ainda tem escrita por fazer.
   * Divergência de número não quebra teste nenhum, o que é exatamente o motivo
   * de ela precisar de um.
   */
  it('as duas contagens de previstas são a mesma, nos cinco templates', () => {
    for (const slug of ['sprint', 'conteudo-do-mes', 'box-do-mes', 'videos-youtube', 'posts-instagram']) {
      // Dois meses de forma diferente: 30 dias com 4 quintas, e 31 com 5.
      for (const inicio of ['2026-11-01', '2027-01-01']) {
        const p = plano(slug, inicio);
        expect(custoDoPlano(p).requisicoes, `${slug} em ${inicio}`).toBe(enumerarNos(p).length);
      }
    }
  });

  it('o mês muda a conta, e é por isso que o critério não pode ser constante', () => {
    expect(custoDoPlano(plano('posts-instagram', '2027-02-01')).requisicoes).toBe(117); // 28 dias
    expect(custoDoPlano(plano('posts-instagram', '2027-01-01')).requisicoes).toBe(129); // 31 dias
    // 129 é exatamente o número do §8.1 — porque o escopo contou um mês de 31 dias.
  });

  it('o detalhe diz de onde vem cada requisição', () => {
    const c = custoDoPlano(plano('posts-instagram', '2026-11-01'));
    expect(c.detalhe).toEqual({
      lista: 1,
      statuses: 1,
      conferencia_de_campos: 1,
      campos: 2,
      tarefas: 120,
      checklists: 0,
      itens_de_checklist: 0,
    });
  });

  it('o sprint é o único com checklist, e ele conta', () => {
    const c = custoDoPlano(plano('sprint', '2026-11-01'));
    expect(c.detalhe.checklists).toBe(1);
    expect(c.detalhe.itens_de_checklist).toBe(2);
  });

  it('a estimativa é o tempo mínimo no ritmo sustentado', () => {
    expect(custoDoPlano(plano('posts-instagram', '2026-11-01')).estimativa).toBe('1m29s');
    expect(comoDuracao(45)).toBe('45s');
    expect(comoDuracao(120)).toBe('2m');
    expect(comoDuracao(91)).toBe('1m31s');
  });
});

describe('plan_hash (3a.5)', () => {
  const p = () => plano('videos-youtube', '2026-11-01');

  it('é estável para o mesmo plano e o mesmo token', () => {
    expect(planHash(p(), 'pk_…aaa')).toBe(planHash(p(), 'pk_…aaa'));
  });

  it('MUDA com o token — é o que faz aplicar recusar hash de outra pessoa', () => {
    expect(planHash(p(), 'pk_…aaa')).not.toBe(planHash(p(), 'pk_…bbb'));
  });

  it('muda quando o plano muda', () => {
    expect(planHash(plano('videos-youtube', '2026-11-01'), 'x')).not.toBe(
      planHash(plano('videos-youtube', '2026-12-01'), 'x'),
    );
    expect(planHash(plano('videos-youtube', '2026-11-01', 'logos'), 'x')).not.toBe(
      planHash(plano('videos-youtube', '2026-11-01', 'timeless'), 'x'),
    );
  });

  it('NÃO muda quando só o nome de uma pessoa muda no ClickUp', () => {
    // O id é a autoridade (§4.2): o que vai ser criado é idêntico, e invalidar o
    // plano por isso seria obrigar a replanejar por uma mudança que não muda nada.
    const original = p();
    const comOutroNome: Plano = {
      ...original,
      tasks: original.tasks.map((t) => ({
        ...t,
        subtasks: t.subtasks.map((s) => ({
          ...s,
          atribuicao: s.atribuicao
            ? { ...s.atribuicao, pessoas: s.atribuicao.pessoas.map((pe) => ({ ...pe, nome: 'Outro Nome' })) }
            : undefined,
        })),
      })),
    };
    expect(planHash(comOutroNome, 'x')).toBe(planHash(original, 'x'));
  });

  it('o canônico ordena as chaves, em qualquer nível', () => {
    expect(canonico({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');
  });
});

describe('allowlist de destino (3a.5)', () => {
  it('o padrão é só o space de testes', () => {
    expect(exigirDestinoPermitido(AMB, 'space:90177957205')).toEqual({ tipo: 'space', id: '90177957205' });
  });

  it('destino fora da lista é recusado, dizendo o que está permitido', () => {
    const erro = pegarErro(() => exigirDestinoPermitido(AMB, 'space:12345'));
    expect(erro).toBeInstanceOf(ErroEsperado);
    expect((erro as ErroEsperado).frase).toContain('space:90177957205');
    expect((erro as ErroEsperado).frase).toContain('CLICKUP_WRITE_SCOPE');
  });

  it('forma errada é recusada antes da allowlist', () => {
    expect(pegarErro(() => parsearDestino('90177957205')).message).toContain('space:<id>');
    expect(pegarErro(() => parsearDestino('space:abc')).message).toContain('dígitos');
  });

  it('planejar confere o destino já no plano, não só no aplicar', () => {
    const s = planejar({
      ambiente: AMB,
      template: 'sprint',
      vars: { numero: 1 },
      destino: 'space:90177957205',
    });
    expect(s.destino).toBe('space:90177957205');
    expect(textoDePlanejar(s)).toContain('Destino conferido: space:90177957205');

    expect(
      pegarErro(() =>
        planejar({ ambiente: AMB, template: 'sprint', vars: { numero: 1 }, destino: 'space:999' }),
      ),
    ).toBeInstanceOf(ErroEsperado);
  });
});

describe('árvore do workspace (3a.3)', () => {
  const RESPOSTAS = (caminho: string) => {
    if (caminho === '/team') return { teams: [{ id: 90171493163, name: 'BARCA' }] };
    if (caminho.startsWith('/team/')) {
      return {
        spaces: [
          { id: 90177957205, name: 'Teste Lucas' },
          { id: 1, name: 'Produção' },
        ],
      };
    }
    if (caminho === '/space/90177957205') return { id: 90177957205, name: 'Teste Lucas' };
    if (caminho.startsWith('/space/') && caminho.includes('/folder')) {
      return { folders: [{ id: 7, name: 'Novembro', lists: [{ id: 70, name: 'Posts', task_count: 124 }] }] };
    }
    if (caminho.startsWith('/space/') && caminho.includes('/list')) {
      return { lists: [{ id: 80, name: 'Avulsa' }] };
    }
    return {};
  };

  it('rasa por padrão: 2 requisições para workspaces e spaces', async () => {
    limparCacheDaArvore();
    const cliente = clienteFalso(RESPOSTAS);
    const a = await lerArvore({ cliente, relogio: relogioFalso() });

    expect(a.requisicoes).toBe(2);
    expect(a.workspaces?.[0]?.nome).toBe('BARCA');
    expect(a.workspaces?.[0]?.spaces.map((s) => s.id)).toEqual(['90177957205', '1']);
    expect(a.space).toBeUndefined();
  });

  it('com space: 3 requisições, e as listas vêm dentro das pastas', async () => {
    limparCacheDaArvore();
    const cliente = clienteFalso(RESPOSTAS);
    const a = await lerArvore({ cliente, space: '90177957205', relogio: relogioFalso() });

    expect(a.requisicoes).toBe(3);
    expect(a.space?.nome).toBe('Teste Lucas');
    expect(a.space?.pastas[0]?.listas[0]).toEqual({ id: '70', nome: 'Posts', tarefas: 124 });
    expect(a.space?.listasSemPasta.map((l) => l.id)).toEqual(['80']);
  });

  it('o cache curto evita a segunda leitura, e expira', async () => {
    limparCacheDaArvore();
    const relogio = relogioFalso();
    const cliente = clienteFalso(RESPOSTAS);

    await lerArvore({ cliente, relogio });
    const segunda = await lerArvore({ cliente, relogio });
    expect(segunda.doCache).toBe(true);
    expect(segunda.requisicoes).toBe(0);
    expect(cliente.requisicoes()).toBe(2);

    relogio.avancar(61_000);
    const terceira = await lerArvore({ cliente, relogio });
    expect(terceira.doCache).toBe(false);
    expect(cliente.requisicoes()).toBe(4);
  });
});

describe('teto de resposta do host mais restrito (3a.6)', () => {
  it('o planejar de posts-instagram inteiro CABE no orçamento do Claude Code', () => {
    const host = identificarHost('claude-code');
    const s = planejar({ ambiente: AMB, template: 'posts-instagram', selo: 'logos', start: '2026-11-01' });

    // A resposta é texto + structuredContent: o teto vale para os dois juntos.
    const tamanho = textoDePlanejar(s).length + JSON.stringify(s).length;
    expect(host.tetoDeResposta).toBe(80_000);
    expect(tamanho, `a resposta tem ${tamanho} caracteres`).toBeLessThan(host.tetoDeResposta);
  });

  it('e o `limite` é o que mantém a folga: 120 tarefas custam 1,8× as 60 do padrão', () => {
    const host = identificarHost('claude-code');
    const comLimite = planejar({
      ambiente: AMB,
      template: 'posts-instagram',
      selo: 'logos',
      start: '2026-11-01',
    });
    const semLimite = planejar({
      ambiente: AMB,
      template: 'posts-instagram',
      selo: 'logos',
      start: '2026-11-01',
      limite: 999,
    });

    // O limite corta a árvore pela metade: 15 das 30 tarefas de topo, cada uma
    // com 3 subtarefas → 60 nós em vez de 120.
    expect(comLimite.tarefas).toHaveLength(60);
    expect(semLimite.tarefas).toHaveLength(120);

    // A folga que importa é a do PADRÃO, porque é o que toda chamada paga: ~11
    // mil caracteres, um sexto do teto do host mais restrito.
    const padrao = textoDePlanejar(comLimite).length + JSON.stringify(comLimite).length;
    expect(padrao, `o padrão tem ${padrao} caracteres`).toBeLessThan(host.tetoDeResposta / 6);

    // Já o `limite: 999` é pedido explícito de ver tudo, e cabe — num terço do
    // teto. O dobro de nós custa menos que o dobro de caracteres porque o texto
    // tem cabeçalho fixo; o que subiu foi o nó, que a 4.2 trocou de linha de
    // texto por objeto estruturado (data em ISO, linhas que casaram em campo
    // próprio) para a dash ler do `structuredContent`. Foi escolha de orçamento,
    // e o `limite` é o que a sustenta.
    //
    // O limite deste teste era `/4` e foi afrouxado para `/3` quando o destino
    // padrão entrou: nesta chamada o `AMB` da suíte tem só o space de testes na
    // allowlist, então a resposta passou a carregar o `destino`, o
    // `destino_origem` e o aviso de "fora da allowlist" — ~270 caracteres que
    // estouravam uma folga que já era de 1,5%. A re-calibração é deliberada e o
    // que ela protege continua valendo: o caminho que TODA chamada paga é o
    // `padrao` acima, e ele segue num sexto do teto. Medido: 20 263 de 80 000.
    const inteiro = textoDePlanejar(semLimite).length + JSON.stringify(semLimite).length;
    expect(inteiro, `a árvore inteira tem ${inteiro} caracteres`).toBeLessThan(host.tetoDeResposta / 3);
    expect(inteiro).toBeGreaterThan(padrao * 1.5);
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
