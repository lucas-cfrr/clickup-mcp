import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ErroDoClickUp } from '../src/core/clickup/client.ts';
import { ehErroEsperado } from '../src/core/erros.ts';
import { agora } from '../src/lib/db.ts';
import { type Contexto, retomar, statusExecucao, minhasExecucoes } from '../src/mcp/tools/aplicar.ts';
import {
  comoTexto,
  ENTRADA_AVULSO,
  planejarAvulso,
  SAIDA_PLANEJAR_AVULSO,
  type ArgumentosDeAvulso,
} from '../src/mcp/tools/avulso.ts';
import { ambienteDeTeste, bancoDeTeste } from './ajuda.ts';
import { clienteFalso, type ClienteFalso } from './ajuda-clickup.ts';

/**
 * `planejar_avulso` fim a fim contra o cliente falso — **o critério de aceite da
 * issue #17**, asserção por asserção:
 *
 * numa lista que já existe, mãe com descrição + três filhas (`Copy`, `Design`,
 * `Postagem`) no selo `logos`, a mãe **sem** vencimento (derivado = o mais
 * tardio das filhas), filhas em datas absolutas e relativas. Ao fim: `parent`
 * nas três, a linha do selo dita em cada uma, `responsaveis` explícito
 * ignorando a grade, filha sem linha **listada** e não omitida, `due_date` em
 * meio-dia local, `status_execucao` completo, e matar no meio + retomar sem
 * duplicar.
 */
const AMB = ambienteDeTeste({ escopoDeEscrita: [{ tipo: 'list', id: '901234567' }] });
const FP = 'pk_…abc123def456';
const LISTA = '901234567';

/** Os membros que `responsaveis` resolve. O cache é banco, e é a borda que o lê. */
function semearMembros(db: DatabaseSync): void {
  const inserir = db.prepare(
    'INSERT INTO clickup_members (clickup_user_id, username, email, team_id, seen_at) VALUES (?,?,?,?,?)',
  );
  inserir.run(101321611, 'Kevin Camargo', 'kevin@barca.cc', '9011', agora());
  inserir.run(999111, 'Lucas Pinheiro', 'lucas@barca.cc', '9011', agora());
}

/**
 * Cliente que se comporta como o ClickUp: guarda o que foi criado por
 * `(mãe, nome)` e sabe responder a leitura da lista com o que existe. É o que
 * permite provar que a retomada não duplica. (Mesma ideia do
 * `tests/execucao.test.ts`, com o `/list` fora: aqui a lista já existe.)
 */
function clickUpFalso(opcoes: { falharNaTarefa?: number } = {}) {
  /**
   * `(mãe, nome) → id` **mais o `date_created`**, que o ClickUp devolve e a
   * reconciliação de um destino `list:<id>` usa para separar tarefa nossa de
   * tarefa que já estava na lista. Sem ele no falso, não se prova nem a
   * reconciliação nem a recusa de adotar tarefa alheia.
   */
  const criadas = new Map<string, { id: string; date_created: string }>();
  const corpos: Record<string, unknown>[] = [];
  let n = 0;
  let tarefas = 0;
  const chave = (pai: string | undefined, nome: string) => `${pai ?? ''}|${nome.toLowerCase()}`;

  const base = clienteFalso(() => ({}));
  const cliente: ClienteFalso = {
    ...base,
    get: async <T>(caminho: string) => (caminho.includes('/field') ? ({ fields: [] } as T) : ({} as T)),
    post: async <T>(caminho: string, corpo?: unknown) => {
      const dados = (corpo ?? {}) as Record<string, unknown>;
      n += 1;
      if (caminho.endsWith('/task')) {
        tarefas += 1;
        if (opcoes.falharNaTarefa !== undefined && tarefas === opcoes.falharNaTarefa) {
          throw new ErroDoClickUp('sem rede', undefined, { deRede: true });
        }
        corpos.push(dados);
        const id = `t${n}`;
        criadas.set(chave(dados['parent'] as string | undefined, String(dados['name'])), {
          id,
          date_created: String(Date.now()),
        });
        return { id } as T;
      }
      return { id: `x${n}` } as T;
    },
    put: async <T>() => ({ id: 'x' }) as T,
    todasAsPaginas: async <T>() => {
      n += 1;
      return [...criadas.entries()].map(([k, v]) => {
        const [pai, nome] = k.split('|');
        return {
          id: v.id,
          name: nome,
          parent: pai === '' ? null : pai,
          date_created: v.date_created,
        } as T;
      });
    },
    requisicoes: () => n,
  };

  return { cliente, criadas, corpos };
}

/**
 * O pedido do critério de aceite. `confirmar: false` é explícito porque o campo
 * é **obrigatório** no `inputSchema` da ferramenta (decisão de 29/10/2026, que
 * desfez o atalho de uma chamada): quem chama declara a intenção, nunca a omite.
 */
const PEDIDO: ArgumentosDeAvulso = {
  destino: `list:${LISTA}`,
  selo: 'logos',
  confirmar: false,
  tarefa: {
    nome: 'Campanha do cliente novo',
    descricao: 'briefing no e-mail de 28/10',
    subtarefas: [
      // Data absoluta.
      { nome: 'Copy', vence_em: '2026-11-16' },
      // `responsaveis` explícito: IGNORA a grade, que daria João Pedro.
      { nome: 'Design', vence_em: '2026-11-18', responsaveis: ['Kevin'] },
      // E a mais tardia das três, que é de onde a mãe herda o vencimento.
      { nome: 'Postagem', vence_em: '2026-11-20' },
      // Nome que não casa linha nenhuma da grade do `logos`.
      { nome: 'Alinhamento com o cliente', vence_em: '2026-11-17' },
    ],
  },
};

describe('planejar_avulso', () => {
  let banco: ReturnType<typeof bancoDeTeste>;
  let db: DatabaseSync;
  let trabalhos: Promise<unknown>[];

  beforeEach(() => {
    banco = bancoDeTeste();
    db = banco.db;
    semearMembros(db);
    trabalhos = [];
  });
  afterEach(() => banco.fechar());

  const contexto = (cliente: ClienteFalso): Contexto => ({
    ambiente: AMB,
    db,
    cliente,
    balde: undefined,
    tokenFp: FP,
    host: 'claude-code',
    agendar: (p) => trabalhos.push(p),
  });

  /**
   * Criar são **duas chamadas**, como no `aplicar`: planeja, alguém lê, confirma
   * com o hash daquele plano. É o que esta função faz — e o fato de ela existir
   * em toda criação da suíte é a forma de o teste afirmar que o caminho curto
   * não existe mais.
   */
  const criar = async (
    cliente: ClienteFalso,
    pedido: ArgumentosDeAvulso = PEDIDO,
  ): Promise<Awaited<ReturnType<typeof planejarAvulso>>> => {
    const c = contexto(cliente);
    const previa = await planejarAvulso(c, { ...pedido, confirmar: false });
    return planejarAvulso(c, {
      ...pedido,
      confirmar: true,
      plan_hash: previa.plan_hash,
      aguardar_segundos: 0,
    });
  };

  describe('com `confirmar: false`: planeja e NÃO escreve', () => {
    it('a saída satisfaz o outputSchema declarado', async () => {
      const { cliente } = clickUpFalso();
      const s = await planejarAvulso(contexto(cliente), PEDIDO);
      // O `additionalProperties: false` do schema publicado descarta a resposta
      // inteira se sobrar campo: aqui ele é conferido contra o próprio zod.
      expect(SAIDA_PLANEJAR_AVULSO.safeParse(s).success).toBe(true);
      expect(s.aplicou).toBe(false);
      expect(cliente.requisicoes()).toBe(0);
    });

    it('a mãe vence no MAIS TARDIO das filhas, e a árvore sai nível a nível', async () => {
      const s = await planejarAvulso(contexto(clickUpFalso().cliente), PEDIDO);

      expect(s.tarefas.map((t) => [t.nome, t.profundidade, t.due_date])).toEqual([
        ['Campanha do cliente novo', 0, '2026-11-20'],
        ['Copy', 1, '2026-11-16'],
        ['Design', 1, '2026-11-18'],
        ['Postagem', 1, '2026-11-20'],
        ['Alinhamento com o cliente', 1, '2026-11-17'],
      ]);
      expect(s.total_de_tarefas).toBe(5);
      expect(s.subtarefas).toBe(4);
      expect(s.primeira_data).toBe('2026-11-16');
      expect(s.ultima_data).toBe('2026-11-20');
      expect(s.tarefas[0]?.descricao).toBe(true);
    });

    it('diz QUAL linha do selo casou em cada tarefa, e o explícito ganha da grade', async () => {
      const s = await planejarAvulso(contexto(clickUpFalso().cliente), PEDIDO);
      const por = (nome: string) => s.tarefas.find((t) => t.nome === nome);

      expect(por('Copy')?.linhas).toEqual(['Copy']);
      expect(por('Copy')?.pessoas).toEqual(['Kevin (Kevin Camargo)']);
      // `Design` traria João Pedro pela grade; o explícito manda.
      expect(por('Design')?.linhas).toEqual(['(explícito)']);
      expect(por('Design')?.pessoas).toEqual(['Kevin (Kevin Camargo)']);
      expect(por('Postagem')?.linhas).toEqual(['Postagem']);
    });

    it('a filha que não casa linha nenhuma é LISTADA, não omitida', async () => {
      const s = await planejarAvulso(contexto(clickUpFalso().cliente), PEDIDO);
      expect(s.sem_responsavel).toEqual(['Campanha do cliente novo', 'Alinhamento com o cliente']);
      // E continua na árvore: listar não é esconder.
      expect(s.tarefas.map((t) => t.nome)).toContain('Alinhamento com o cliente');

      const texto = comoTexto(s);
      expect(texto).toContain('Alinhamento com o cliente — vence 17/11 · SEM responsável');
      expect(texto).toContain('2 tarefa(s) sem responsável');
      expect(texto).toContain('o casamento é por "contém"');
    });

    it('o custo não conta a lista nem os status, porque a lista já existe', async () => {
      const s = await planejarAvulso(contexto(clickUpFalso().cliente), PEDIDO);
      // 5 tarefas, zero lista, zero statuses, zero campos.
      expect(s.custo.requisicoes).toBe(5);
      expect(s.lista_ja_existe).toBe(true);
      expect(s.lista).toBe(`list:${LISTA}`);
      expect(comoTexto(s)).toContain('status dela não são tocados');
    });

    it('o texto traz o custo, a linha do selo e o plan_hash', async () => {
      const texto = comoTexto(await planejarAvulso(contexto(clickUpFalso().cliente), PEDIDO));
      expect(texto).toContain('Custo: 5 requisições');
      expect(texto).toContain('Copy — vence 16/11 · linha Copy → Kevin (Kevin Camargo)');
      expect(texto).toContain('plan_hash');
    });

    /**
     * **O texto é instrução para o MODELO, e já esteve errada.** Ele dizia
     * "repita esta chamada com `confirmar: true`", e foi o que o modelo fez num
     * host de verdade (29/10/2026): planejou e criou sozinho, sem ninguém ver, e
     * a dash apareceu duas vezes — a segunda já com a tarefa criada. Quem
     * confirma é a pessoa, pelo botão.
     *
     * Este teste é a guarda disso, e vale mais do que parece: a frase não tem
     * tipo, não tem compilador e não tem teste natural, e é o que decide o
     * comportamento do produto no host.
     */
    it('o texto MANDA esperar a pessoa, e não manda o modelo repetir a chamada', async () => {
      const texto = comoTexto(await planejarAvulso(contexto(clickUpFalso().cliente), PEDIDO));

      expect(texto).toContain('NÃO repita esta chamada por conta própria');
      expect(texto).toContain('espere a pessoa confirmar');
      expect(texto).not.toContain('repita esta chamada com');
      // E o caminho de quem não tem dash continua escrito, com o "pergunte"
      // antes do "repita": é o único host em que o modelo confirma.
      expect(texto).toMatch(/não renderiza dash[\s\S]*PERGUNTE/);
    });

    it('o plan_hash de dois planejamentos iguais é o mesmo, e é conferido quando vem', async () => {
      const c = contexto(clickUpFalso().cliente);
      const a = await planejarAvulso(c, PEDIDO);
      const b = await planejarAvulso(c, { ...PEDIDO, plan_hash: a.plan_hash });
      expect(b.plan_hash).toBe(a.plan_hash);

      await expect(planejarAvulso(c, { ...PEDIDO, plan_hash: 'f'.repeat(64) })).rejects.toThrow(
        /não corresponde ao pedido de agora/,
      );
    });

    it('destino fora da allowlist recusa ANTES de qualquer outra coisa', async () => {
      const c: Contexto = { ...contexto(clickUpFalso().cliente), ambiente: ambienteDeTeste() };
      try {
        await planejarAvulso(c, PEDIDO);
        expect.unreachable('deveria ter sido recusado');
      } catch (erro) {
        expect(ehErroEsperado(erro)).toBe(true);
        expect(ehErroEsperado(erro) ? erro.frase : '').toContain('não é permitido');
      }
    });

    it('nome de pessoa que não resolve é recusa agregada, com o nome dentro', async () => {
      await expect(
        planejarAvulso(contexto(clickUpFalso().cliente), {
          ...PEDIDO,
          tarefa: { nome: 'Mãe', vence_em: 'hoje', responsaveis: ['Ninguém Aqui'] },
        }),
      ).rejects.toThrow(/'Ninguém Aqui': nenhum membro do workspace encontrado/);
    });
  });

  describe('o pedido ecoado, que é o que a dash usa para confirmar', () => {
    it('volta resolvido: datas em ISO e pessoas pelo username', async () => {
      const s = await planejarAvulso(contexto(clickUpFalso().cliente), {
        ...PEDIDO,
        tarefa: {
          nome: 'Mãe',
          descricao: 'o briefing',
          // Expressões, não datas: é o que a dash NÃO pode receber de volta.
          vence_em: 'em 10 dias',
          subtarefas: [{ nome: 'Copy', vence_em_dias: -3, responsaveis: ['Kevin'] }],
        },
      });

      expect(s.pedido.destino).toBe(`list:${LISTA}`);
      expect(s.pedido.selo).toBe('logos');
      expect(s.pedido.tarefa.descricao).toBe('o briefing');
      // A expressão virou ISO, e é isso que torna a confirmação determinística:
      // ecoar 'em 10 dias' faria uma dash aberta às 23h59 e confirmada às 00h01
      // criar um plano diferente do revisado.
      expect(s.pedido.tarefa.vence_em).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(s.pedido.tarefa.vence_em).not.toBe('em 10 dias');
      // E o nome da pessoa volta pelo `username` do ClickUp, que resolve exato.
      expect(s.pedido.tarefa.subtarefas?.[0]?.responsaveis).toEqual(['Kevin Camargo']);
      expect(s.pedido.tarefa.subtarefas?.[0]?.vence_em_dias).toBe(-3);
    });

    it('**reenviar o pedido ecoado dá o MESMO plan_hash** — é o que a dash depende', async () => {
      // Sem isto o botão da dash recusaria sozinho: ela confirma reenviando o
      // pedido que recebeu, e um hash diferente é a recusa do §4.2.
      const c = contexto(clickUpFalso().cliente);
      const comExpressao = await planejarAvulso(c, {
        ...PEDIDO,
        tarefa: {
          nome: 'Mãe',
          vence_em: 'em 10 dias',
          subtarefas: [{ nome: 'Copy', vence_em_dias: -3, responsaveis: ['Kevin'] }],
        },
      });

      const reenviado = await planejarAvulso(c, {
        confirmar: false,
        destino: comExpressao.pedido.destino,
        ...(comExpressao.pedido.lista === undefined ? {} : { lista: comExpressao.pedido.lista }),
        ...(comExpressao.pedido.selo === undefined ? {} : { selo: comExpressao.pedido.selo }),
        tarefa: comExpressao.pedido.tarefa,
      });

      expect(reenviado.plan_hash).toBe(comExpressao.plan_hash);
      // E o eco do eco é estável: a dash pode confirmar depois de recarregar.
      expect(reenviado.pedido).toEqual(comExpressao.pedido);
    });

    it('o eco satisfaz o outputSchema, que é fechado', async () => {
      const s = await planejarAvulso(contexto(clickUpFalso().cliente), PEDIDO);
      expect(SAIDA_PLANEJAR_AVULSO.safeParse(s).success).toBe(true);
      // Três níveis de subtarefa é o que o inputSchema declara; o eco não pode
      // sobrar campo em nenhum deles.
      expect(s.pedido.tarefa.subtarefas?.length).toBe(4);
    });
  });

  describe('`confirmar: true` + `plan_hash` cria', () => {
    it('`confirmar: true` SEM `plan_hash` é recusa que diz que a revisão foi pulada', async () => {
      const { cliente, corpos } = clickUpFalso();
      try {
        await planejarAvulso(contexto(cliente), { ...PEDIDO, confirmar: true });
        expect.unreachable('deveria ter sido recusado');
      } catch (erro) {
        expect(ehErroEsperado(erro)).toBe(true);
        const frase = ehErroEsperado(erro) ? erro.frase : '';
        // A frase acusa a revisão pulada, não template editado: quem chamou sem
        // hash não errou o hash.
        expect(frase).toContain('exige o `plan_hash`');
        expect(frase).toContain('confirmar: false');
      }
      // E nada foi escrito: a recusa vem antes de qualquer POST.
      expect(corpos).toEqual([]);
      expect(cliente.requisicoes()).toBe(0);
    });

    it('cria mãe + 4 filhas, com `parent` nas filhas e due_date em meio-dia local', async () => {
      const { cliente, corpos } = clickUpFalso();
      const s = await criar(cliente);

      expect(s.aplicou).toBe(true);
      expect(s.execucao_id).toBeDefined();
      await Promise.all(trabalhos);

      expect(corpos).toHaveLength(5);
      const mae = corpos[0] as Record<string, unknown>;
      expect(mae['name']).toBe('Campanha do cliente novo');
      expect(mae['description']).toBe('briefing no e-mail de 28/10');
      expect(mae['parent']).toBeUndefined();
      // Meio-dia LOCAL, armadilha 4: em TZ=UTC este número é outro, e
      // tests/fuso.test.ts é quem diz que a culpa é do fuso.
      expect(mae['due_date']).toBe(new Date(2026, 10, 20, 12, 0, 0, 0).getTime());

      const filhas = corpos.slice(1);
      expect(filhas.every((f) => f['parent'] === 't1')).toBe(true);
      expect(filhas.map((f) => f['name'])).toEqual([
        'Copy',
        'Design',
        'Postagem',
        'Alinhamento com o cliente',
      ]);
      // `Design` recebeu o explícito; a sem linha não recebeu ninguém.
      expect(filhas[1]?.['assignees']).toEqual([101321611]);
      expect(filhas[3]?.['assignees']).toBeUndefined();
      // Nenhuma lista criada e nenhum status tocado.
      expect(cliente.caminhos.filter((c) => c.endsWith('/list'))).toEqual([]);
    });

    it('status_execucao enxerga a execução, com a procedência `(avulso)`', async () => {
      const { cliente } = clickUpFalso();
      const s = await criar(cliente);
      await Promise.all(trabalhos);

      const st = await statusExecucao(contexto(cliente), s.execucao_id as number, 0);
      expect(st.status).toBe('concluida');
      expect(st.template).toBe('(avulso)');
      expect(st.selo).toBe('logos');
      expect(st.destino).toBe(`list:${LISTA}`);
      expect(st.escritas_ok).toBe(5);
      expect(st.escritas_com_erro).toBe(0);
      // A "lista criada" de um avulso é a do destino — ele não cria nenhuma.
      expect(st.lista_criada).toBe(LISTA);
      // E as previstas são remontadas da ESPEC guardada, não de arquivo nenhum.
      expect(st.requisicoes_previstas).toBe(5);

      expect(minhasExecucoes(contexto(cliente)).execucoes[0]?.template).toBe('(avulso)');
    });

    it('a espec fica guardada no registro, e é ela que a retomada remonta', async () => {
      const { cliente } = clickUpFalso();
      const s = await criar(cliente);
      await Promise.all(trabalhos);

      const linha = db
        .prepare('SELECT template, espec FROM execucoes WHERE id = ?')
        .get(s.execucao_id as number) as unknown as { template: string; espec: string | null };

      expect(linha.template).toBe('(avulso)');
      expect(linha.espec).not.toBeNull();
      const espec = JSON.parse(linha.espec as string) as { list: { name: string } };
      expect(espec.list.name).toBe(`list:${LISTA}`);
    });
  });

  /**
   * O teto de três níveis é escolha; o teto **mudo** era defeito. `z.object` tira
   * chave desconhecida em vez de reprovar, então um pedido de quatro níveis saía
   * do parse com `success: true` e o fundo da árvore descartado — a dash mostra
   * três, a pessoa confirma, e as tarefas de baixo nunca são criadas, sem recusa
   * e sem aviso. Esta é a guarda da frase.
   */
  describe('o quarto nível de subtarefa é RECUSADO, não descartado em silêncio', () => {
    const ENTRADA = z.object(ENTRADA_AVULSO);
    const comNiveis = (n: number): Record<string, unknown> =>
      n === 1 ? { nome: `n${n}` } : { nome: `n${n}`, subtarefas: [comNiveis(n - 1)] };
    const pedido = (n: number) => ({ destino: `list:${LISTA}`, confirmar: false, tarefa: comNiveis(n) });

    it('três níveis passam, e o terceiro sobrevive ao parse', () => {
      const r = ENTRADA.safeParse(pedido(3));
      expect(r.success).toBe(true);
      const tarefa = r.data?.tarefa as { subtarefas?: { subtarefas?: { nome: string }[] }[] };
      expect(tarefa.subtarefas?.[0]?.subtarefas?.[0]?.nome).toBe('n1');
    });

    it('quatro níveis é recusa, com a frase que diz qual é o teto', () => {
      const r = ENTRADA.safeParse(pedido(4));
      expect(r.success).toBe(false);
      const issues = JSON.stringify(r.error?.issues ?? []);
      expect(issues).toContain('não existe quarto nível de subtarefa');
      // E a recusa aponta onde: é a profundidade, não o pedido todo.
      expect(issues).toContain('subtarefas');
    });
  });

  describe('matar no meio e retomar NÃO duplica', () => {
    it('a filha incerta é reconciliada pela leitura da lista, e não é recriada', async () => {
      // 1 — a terceira escrita (a filha `Design`) morre por rede: fica INCERTA,
      // porque pode ter chegado do outro lado.
      const primeiro = clickUpFalso({ falharNaTarefa: 3 });
      const s = await criar(primeiro.cliente);
      await Promise.all(trabalhos);
      const id = s.execucao_id as number;

      const antes = await statusExecucao(contexto(primeiro.cliente), id, 0);
      expect(antes.escritas_incertas).toBe(1);
      expect(antes.status).toBe('parcial');

      // 2 — a retomada vê que a tarefa EXISTE do outro lado (o cliente falso a
      // devolve na leitura, como o ClickUp faria) e não a recria.
      const segundo = clickUpFalso();
      for (const [k, v] of primeiro.criadas) segundo.criadas.set(k, v);
      // E a tarefa incerta existia mesmo: o POST chegou, a resposta não voltou.
      segundo.criadas.set('t1|design', { id: 'tIncerta', date_created: String(Date.now()) });

      trabalhos = [];
      const r = await retomar(contexto(segundo.cliente), id);
      await Promise.all(trabalhos);

      expect(r.iniciada).toBe(true);
      expect(r.reconciliados).toBe(1);

      // A prova de que não duplicou: nenhum POST de `Design` na segunda rodada.
      expect(segundo.corpos.map((c) => c['name'])).not.toContain('Design');

      const depois = await statusExecucao(contexto(segundo.cliente), id, 0);
      expect(depois.status).toBe('concluida');
      // Uma tarefa por nó do plano, nunca duas.
      const criadas = db
        .prepare(
          `SELECT node_id, COUNT(*) AS n FROM execucao_itens
            WHERE execucao_id = ? AND estado = 'ok' AND clickup_id IS NOT NULL GROUP BY node_id`,
        )
        .all(id) as unknown as { node_id: string; n: number }[];
      expect(criadas.every((c) => c.n === 1)).toBe(true);
      expect(criadas).toHaveLength(5);
    });

    it('o `start` e o `today` ficam na procedência, e é o que mantém a retomada possível', async () => {
      // O defeito pregado: as datas da espec são ISO absoluto, mas é o
      // `buildPlan` que injeta `today`, `start` e companhia e renderiza nome e
      // descrição. Sem os dois gravados, a remontagem usa o relógio DELA, o hash
      // deixa de bater **no dia seguinte** e `retomar_execucao` recusa para
      // sempre acusando um template que, num avulso, não existe.
      const primeiro = clickUpFalso({ falharNaTarefa: 2 });
      const pedido: ArgumentosDeAvulso = {
        destino: `list:${LISTA}`,
        confirmar: false,
        tarefa: {
          nome: 'Fechamento do mês',
          vence_em: '2026-12-01',
          subtarefas: [{ nome: 'Copy', vence_em_dias: -3 }],
        },
      };
      const comConfirmar = await criar(primeiro.cliente, pedido);
      await Promise.all(trabalhos);
      const id = comConfirmar.execucao_id as number;

      const vars = JSON.parse(
        (db.prepare('SELECT vars FROM execucoes WHERE id = ?').get(id) as unknown as { vars: string }).vars,
      ) as Record<string, { valor: string }>;
      expect(vars['start']?.valor).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(vars['today']?.valor).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      // E a retomada remonta o MESMO plano: se ela recusasse, a frase seria "o
      // plano não é mais o mesmo", e é essa que os dois evitam.
      trabalhos = [];
      const r = await retomar(contexto(clickUpFalso().cliente), id);
      expect(r.iniciada).toBe(true);
      await Promise.all(trabalhos);
    });

    /**
     * **A tarefa alheia não é adotada.** Até a 4c a lista era sempre criada pela
     * execução, então colisão de nome dentro dela era necessariamente escrita
     * nossa. Numa lista que já existe, não: um `Campanha do cliente novo` que
     * alguém mantém casa a chave `('' | nome)` igual, e reconciliar gravaria o id
     * DELE no nosso nó — a mãe nunca seria criada e as filhas nasceriam embaixo
     * da tarefa do estranho, com o registro append-only guardando isso para
     * sempre.
     */
    it('tarefa que já estava na lista NÃO é reconciliada como se fosse nossa', async () => {
      // A mãe (a primeira escrita) morre por rede: fica incerta.
      const primeiro = clickUpFalso({ falharNaTarefa: 1 });
      const s = await criar(primeiro.cliente);
      await Promise.all(trabalhos);
      const id = s.execucao_id as number;

      const antes = await statusExecucao(contexto(primeiro.cliente), id, 0);
      expect(antes.escritas_incertas).toBe(1);

      // E na lista há uma tarefa homônima que NÃO é nossa: ela já estava lá
      // antes de a execução começar.
      const segundo = clickUpFalso();
      for (const [k, v] of primeiro.criadas) segundo.criadas.set(k, v);
      segundo.criadas.set('|campanha do cliente novo', {
        id: 'tDeOutraPessoa',
        date_created: String(Date.parse(antes.criada_em) - 60_000),
      });

      trabalhos = [];
      const r = await retomar(contexto(segundo.cliente), id);
      await Promise.all(trabalhos);

      // Nada reconciliado, e a mãe recriada: duplicar é visível e desfazível,
      // adotar a tarefa de outra pessoa não é nenhum dos dois.
      expect(r.reconciliados).toBe(0);
      expect(segundo.corpos.map((c) => c['name'])).toContain('Campanha do cliente novo');
      const idsDaMae = db
        .prepare(
          `SELECT clickup_id FROM execucao_itens
            WHERE execucao_id = ? AND node_id = 'task[0]' AND estado = 'ok'`,
        )
        .all(id) as unknown as { clickup_id: string }[];
      expect(idsDaMae.map((l) => l.clickup_id)).not.toContain('tDeOutraPessoa');
    });

    it('a retomada conta os nós SEM o da lista, que não existe num avulso', async () => {
      const primeiro = clickUpFalso({ falharNaTarefa: 3 });
      const s = await criar(primeiro.cliente);
      await Promise.all(trabalhos);

      trabalhos = [];
      const r = await retomar(contexto(clickUpFalso().cliente), s.execucao_id as number);
      await Promise.all(trabalhos);
      // 5 nós no total, e nenhum deles é `list`: sem isso, toda execução avulsa
      // ficaria permanentemente "faltando 1".
      expect(r.ja_criados + r.faltando).toBe(5);
    });
  });
});
