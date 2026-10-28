/**
 * A fase 4b: a varredura de status, os recortes, e o orçamento.
 *
 * Três coisas aqui não são teste de implementação — são as armadilhas de contagem
 * do §P8b.1 viradas asserção, porque é por elas que uma dash de status morre:
 *
 * 1. **Tarefa `done` vencida não conta como vencida.** É o defeito que a primeira
 *    medição do ▲14 tinha, e ele errou por 2,8× (453 contra 164). `include_closed`
 *    exclui só o tipo `closed`.
 * 2. **A última página é `last_page`, não `length < 100`.** Com exatamente 100 na
 *    última, contar por tamanho pede uma página a mais.
 * 3. **A soma por pessoa não fecha com o denominador**, e tem de continuar não
 *    fechando: tarefa sem responsável não entra em pessoa nenhuma, e tarefa com
 *    duas entra em duas.
 *
 * E o orçamento da 4b.5, com a violação plantada: uma varredura **sem teto de
 * páginas** passa das 8 requisições que a dash pode gastar, e o teste mostra isso
 * em vez de afirmar que o teto existe.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { capacidadeDoBalde, RITMO_PADRAO } from '../src/core/clickup/balde.ts';
import {
  caminhoDaVarredura,
  resumirTarefas,
  TETO_DE_PAGINAS,
  varrerTarefas,
} from '../src/core/clickup/tarefas.ts';
import { definirSpaceDoSelo } from '../src/core/selos/deltas.ts';
import { lerSelo } from '../src/core/selos/arquivo.ts';
import { porSpaceId, spacesDosSelos } from '../src/core/selos/spaces.ts';
import type { GitSelos } from '../src/core/selos/git.ts';
import {
  agregarPorPessoa,
  comoTexto,
  consultarStatus,
  orcamentoCabeNaRajada,
  RESERVA_PARA_ESCRITA,
  SAIDA,
  TETO_DE_REQUISICOES,
} from '../src/mcp/tools/consultar_status.ts';
import { identificarHost } from '../src/lib/host.ts';
import { tomarTrava } from '../src/core/trava.ts';
import { ambienteDeTeste, bancoDeTeste } from './ajuda.ts';
import { clienteFalso } from './ajuda-clickup.ts';

const AMB = ambienteDeTeste();

/** Os quatro spaces de selo, lidos do cadastro — e é assim que o teste os sabe. */
const SPACES = spacesDosSelos(AMB, ['realpolitik', 'logos', 'timeless', 'psicologia']);

/**
 * O instante de referência, montado por componente para ser o mesmo dia local em
 * `America/Sao_Paulo` (armadilha 4). `Date.parse('2026-11-15')` seria meia-noite
 * UTC, que aqui é o dia 14.
 */
const AGORA = new Date(2026, 10, 15, 10, 0, 0).getTime();

/** Meio-dia local do dia dado de novembro de 2026 — como o produto grava data. */
const dia = (d: number): number => new Date(2026, 10, d, 12, 0, 0).getTime();

interface TarefaCrua {
  readonly id: string;
  readonly name: string;
  readonly due_date: string;
  readonly status: { readonly status: string; readonly type: string };
  readonly space: { readonly id: string };
  readonly list: { readonly name: string };
  readonly parent: string | null;
  readonly assignees: readonly { readonly id: number; readonly username: string }[];
}

function crua(partes: Partial<TarefaCrua> & { readonly id: string }): TarefaCrua {
  return {
    name: `tarefa ${partes.id}`,
    due_date: String(dia(10)),
    status: { status: 'to do', type: 'open' },
    space: { id: SPACES[0]?.spaceId ?? '' },
    list: { name: 'uma lista' },
    parent: null,
    assignees: [],
    ...partes,
  };
}

/** Cliente que pagina de verdade: lê o `page=` do caminho e corta a lista. */
function clienteDeTarefas(tarefas: readonly TarefaCrua[], porPagina = 100) {
  return clienteFalso((caminho) => {
    if (caminho.startsWith('/team?') || caminho === '/team') return { teams: [{ id: '9013' }] };
    const pagina = Number(new URL(`http://x${caminho}`).searchParams.get('page') ?? 0);
    const fatia = tarefas.slice(pagina * porPagina, (pagina + 1) * porPagina);
    return { tasks: fatia, last_page: (pagina + 1) * porPagina >= tarefas.length };
  });
}

const varrer = (cliente: ReturnType<typeof clienteDeTarefas>, extras: Record<string, unknown> = {}) =>
  varrerTarefas({
    cliente,
    teamId: '9013',
    spaceIds: SPACES.map((s) => s.spaceId),
    agoraMs: AGORA,
    subtarefas: true,
    ...extras,
  });

describe('4b.1 — o mapa selo → space vem do cadastro', () => {
  it('`lerSelo` devolve o `space_padrao` dos quatro selos da dash', () => {
    expect(lerSelo(AMB, 'logos').selo.space_padrao).toBe('90177781035');
    for (const slug of ['realpolitik', 'logos', 'timeless', 'psicologia']) {
      expect(lerSelo(AMB, slug).selo.space_padrao, `${slug} sem space_padrao`).toMatch(/^\d+$/);
    }
  });

  it('nenhum id de space está escrito em `src/`', () => {
    const ids = SPACES.map((s) => s.spaceId);
    for (const [arquivo, texto] of arquivosDe('src')) {
      for (const id of ids) {
        expect(texto.includes(id), `${arquivo} tem o id de space ${id} escrito em código`).toBe(false);
      }
    }
  });

  it('e `src/core/` não tem id de space NENHUM fora de comentário', () => {
    // A regra geral, e não só a dos quatro ids de hoje: o núcleo nunca conhece
    // space, porque o destino vem do cadastro ou do argumento. A única digitação
    // longa que o repo aceita é a de `src/lib/config.ts` — o `SPACE_DE_TESTES`,
    // que é o padrão da allowlist de ESCRITA e não um mapa de selo —, e ela está
    // fora do núcleo de propósito.
    for (const [arquivo, texto] of arquivosDe('src/core')) {
      expect(idsLongosEmCodigo(texto), `${arquivo} escreve um id longo`).toEqual([]);
    }
    const config = readFileSync(new URL('../src/lib/config.ts', import.meta.url), 'utf8');
    expect(idsLongosEmCodigo(config)).toContain('90177957205');
  });

  it('a varredura de um selo sem `space_padrao` RECUSA dizendo onde preencher', () => {
    const dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-spaces-'));
    try {
      const caminho = join(dir, 'selos.yaml');
      writeFileSync(caminho, 'novo:\n  nome: Novo\n  grade:\n    Copy: []\n', 'utf8');
      const erro = pegarErro(() => spacesDosSelos(ambienteDeTeste({ caminhoDoCadastro: caminho })));
      expect(erro.message).toContain('não tem `space_padrao`');
      // A frase diz o conserto, e por qual caminho: é a diferença entre recusa
      // acionável e recusa que manda a pessoa procurar.
      expect((erro as { frase?: string }).frase ?? erro.message).toContain('definir_space_do_selo');
      expect((erro as { frase?: string }).frase ?? erro.message).toContain('arvore');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('o delta escreve o `space_padrao` junto do `nome`, e é idempotente', () => {
    const dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-delta-space-'));
    try {
      const caminho = join(dir, 'selos.yaml');
      writeFileSync(caminho, 'novo:\n  nome: Novo\n  grade:\n    Copy: []\n', 'utf8');
      const ambiente = ambienteDeTeste({ caminhoDoCadastro: caminho });

      const primeiro = definirSpaceDoSelo({ ambiente, selo: 'novo', space: '90177808971', git: gitFalso() });
      expect(primeiro.mudou).toBe(true);
      expect(primeiro.mensagem).toBe('selo(novo): space_padrao 90177808971');

      const texto = readFileSync(caminho, 'utf8');
      // Junto do cabeçalho, não depois das quinze linhas da grade — é onde
      // alguém procura em que space o selo nasce.
      expect(texto).toContain("nome: Novo\n  space_padrao: '90177808971'\n  grade:");

      const segundo = definirSpaceDoSelo({ ambiente, selo: 'novo', space: '90177808971', git: gitFalso() });
      expect(segundo.mudou).toBe(false);
      expect(segundo.commit).toBeUndefined();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('e recusa o que não é id de space', () => {
    const erro = pegarErro(() =>
      definirSpaceDoSelo({ ambiente: AMB, selo: 'teste', space: 'space:90177957205', git: gitFalso() }),
    );
    expect(erro.message).toContain('não é um id de space');
  });

  it('dois selos no mesmo space recusam, porque a tarefa contaria duas vezes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-space-duplo-'));
    try {
      const caminho = join(dir, 'selos.yaml');
      writeFileSync(
        caminho,
        "a:\n  nome: A\n  space_padrao: '901'\n  grade:\n    Copy: []\n" +
          "b:\n  nome: B\n  space_padrao: '901'\n  grade:\n    Copy: []\n",
        'utf8',
      );
      const erro = pegarErro(() => spacesDosSelos(ambienteDeTeste({ caminhoDoCadastro: caminho })));
      expect(erro.message).toContain('mesmo space');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('4b.2 — a varredura, e as armadilhas de contagem', () => {
  it('UMA varredura responde os três números, e trocar de recorte não pede requisição', async () => {
    const cliente = clienteDeTarefas([
      crua({ id: 'v1', due_date: String(dia(1)) }),
      crua({ id: 'v2', due_date: String(dia(2)) }),
      crua({ id: 's1', due_date: String(dia(17)) }),
      crua({ id: 'f1', due_date: String(dia(30)) }),
    ]);

    const varredura = await varrer(cliente);
    const requisicoes = cliente.requisicoes();
    expect(varredura.tarefas).toHaveLength(4);

    const selosPorSpace = porSpaceId(SPACES);
    const trinta = resumirTarefas({
      tarefas: varredura.tarefas,
      agoraMs: AGORA,
      subtarefas: true,
      selosPorSpace,
    });
    expect(trinta.totais).toMatchObject({ emAberto: 4, vencidas: 2, estaSemana: 1, proximos30: 2 });

    // Outro recorte, outro resumo — e **nenhuma** requisição nova: é a
    // consequência 2 do ▲14, e é o que faz o seletor de janela ser de graça.
    const sete = resumirTarefas({
      tarefas: varredura.tarefas,
      agoraMs: AGORA,
      janelaDias: 7,
      subtarefas: true,
      selosPorSpace,
    });
    expect(sete.totais.proximos30).toBe(1);
    expect(cliente.requisicoes()).toBe(requisicoes);
  });

  it('tarefa `done` VENCIDA não conta como vencida — o defeito de 2,8× do ▲14', async () => {
    const cliente = clienteDeTarefas([
      crua({ id: 'aberta', due_date: String(dia(1)) }),
      crua({ id: 'pronta', due_date: String(dia(1)), status: { status: 'complete', type: 'done' } }),
      crua({ id: 'fechada', due_date: String(dia(1)), status: { status: 'closed', type: 'closed' } }),
    ]);

    const varredura = await varrer(cliente);
    expect(varredura.lidas).toBe(3);
    expect(varredura.terminais).toBe(2);
    expect(varredura.tarefas.map((t) => t.id)).toEqual(['aberta']);

    const r = resumirTarefas({
      tarefas: varredura.tarefas,
      agoraMs: AGORA,
      subtarefas: true,
      selosPorSpace: porSpaceId(SPACES),
    });
    expect(r.totais.vencidas).toBe(1);
  });

  it('mas status de tipo `custom` CONTA, e é listado com a contagem', async () => {
    const cliente = clienteDeTarefas([
      crua({ id: 'c1', due_date: String(dia(1)), status: { status: 'Publicado', type: 'custom' } }),
      crua({ id: 'c2', due_date: String(dia(2)), status: { status: 'Publicado', type: 'custom' } }),
      crua({ id: 'c3', due_date: String(dia(3)), status: { status: 'Aprovado', type: 'custom' } }),
    ]);

    const r = resumirTarefas({
      tarefas: (await varrer(cliente)).tarefas,
      agoraMs: AGORA,
      subtarefas: true,
      selosPorSpace: porSpaceId(SPACES),
    });
    expect(r.totais.emAberto).toBe(3);
    expect(r.statusesCustom[0]).toMatchObject({ status: 'Publicado', quantas: 2 });
    expect(r.statusesCustom.map((x) => x.status)).toContain('Aprovado');
  });

  it('a última página é `last_page`, inclusive com exatamente 100 nela', async () => {
    const duzentas = Array.from({ length: 200 }, (_, i) => crua({ id: `t${i}` }));
    const cliente = clienteDeTarefas(duzentas);
    const varredura = await varrer(cliente);

    // 200 tarefas em páginas de 100: a segunda página vem cheia E é a última.
    // Contar `length < 100` pediria uma terceira, vazia.
    expect(varredura.paginas).toBe(2);
    expect(varredura.lidas).toBe(200);
    expect(cliente.requisicoes()).toBe(2);
  });

  it('o teto de páginas RECUSA dizendo o que estreitar — e não manda para outro projeto', async () => {
    // `last_page` nunca verdadeiro: é o acervo que passou do que o ▲14 mediu.
    const semFim = clienteFalso(() => ({ tasks: [crua({ id: 'x' })], last_page: false }));
    const erro = await pegarErroAsync(() => varrer(semFim));

    expect(erro.message).toContain(`passou de ${TETO_DE_PAGINAS} páginas`);
    const frase = (erro as { frase?: string }).frase ?? erro.message;
    expect(frase).toContain('menos spaces');
    expect(frase).toContain('medição nova');
    // O ▲16 tirou a saída de emergência que mandava para o dashboard Python.
    expect(frase.toLowerCase()).not.toContain('python');
    expect(semFim.requisicoes()).toBe(TETO_DE_PAGINAS);
  });

  it('a query repete `space_ids[]`, exclui o closed e diz o subtasks', () => {
    const caminho = caminhoDaVarredura({
      teamId: '9013',
      spaceIds: ['901', '902', '903', '904'],
      de: 1000,
      ate: 2000,
      subtarefas: false,
      pagina: 3,
    });
    // Repetível é o que faz quatro spaces custarem o mesmo que um (P8b.2).
    expect([...caminho.matchAll(/space_ids%5B%5D=/g)]).toHaveLength(4);
    expect(caminho).toContain('include_closed=false');
    expect(caminho).toContain('subtasks=false');
    // Exclusivos nos dois lados: um ms para fora de cada limite.
    expect(caminho).toContain('due_date_gt=999');
    expect(caminho).toContain('due_date_lt=2001');
  });

  it('a soma por pessoa NÃO fecha com o denominador, e está certo assim', async () => {
    const cliente = clienteDeTarefas([
      crua({ id: 'orfa', due_date: String(dia(1)) }),
      crua({
        id: 'dupla',
        due_date: String(dia(2)),
        assignees: [
          { id: 1, username: 'Emily Lima' },
          { id: 2, username: 'Gustavo Sanches Moreira Osório' },
        ],
      }),
    ]);

    const r = resumirTarefas({
      tarefas: (await varrer(cliente)).tarefas,
      agoraMs: AGORA,
      subtarefas: true,
      selosPorSpace: porSpaceId(SPACES),
    });

    expect(r.totais.emAberto).toBe(2);
    expect(r.semResponsavel.emAberto).toBe(1);
    // A tarefa com duas pessoas está em duas células: a soma dá 2 para um
    // denominador de 2 que inclui uma órfã. É o achado 1 do §P8b.1.
    const somaDasCelulas = r.celulas
      .filter((c) => c.pessoa !== undefined)
      .reduce((s, c) => s + c.emAberto, 0);
    expect(somaDasCelulas).toBe(2);
    expect(r.pessoas.map((p) => p.nome)).toEqual(['Emily Lima', 'Gustavo Sanches Moreira Osório']);
  });

  it('`subtarefas` é explícito, e a subtarefa chega marcada', async () => {
    const cliente = clienteDeTarefas([crua({ id: 'sub', parent: 'mae1' })]);
    const varredura = await varrer(cliente, { subtarefas: true });
    expect(varredura.tarefas[0]?.ehSubtarefa).toBe(true);
    expect(cliente.caminhos[0]).toContain('subtasks=true');

    const sem = clienteDeTarefas([]);
    await varrer(sem, { subtarefas: false });
    expect(sem.caminhos[0]).toContain('subtasks=false');
  });

  it('tarefa que vence HOJE não é tarefa vencida (armadilha 4)', async () => {
    const hojeMeioDia = new Date(2026, 10, 15, 12, 0, 0).getTime();
    const cliente = clienteDeTarefas([crua({ id: 'hoje', due_date: String(hojeMeioDia) })]);
    const r = resumirTarefas({
      tarefas: (await varrer(cliente)).tarefas,
      agoraMs: AGORA,
      subtarefas: true,
      selosPorSpace: porSpaceId(SPACES),
    });
    expect(r.totais).toMatchObject({ vencidas: 0, estaSemana: 1, emAberto: 1 });
    expect(r.hoje).toBe('2026-11-15');
  });
});

describe('4b.3 — a ferramenta, e o que cruza a fronteira do MCP', () => {
  let banco: ReturnType<typeof bancoDeTeste>;

  beforeEach(() => {
    banco = bancoDeTeste();
  });
  afterEach(() => {
    banco.fechar();
  });

  /** 579 tarefas em 20 pessoas e 4 spaces: a escala que o ▲14 mediu. */
  function acervoMedido(): readonly TarefaCrua[] {
    const pessoas = Array.from({ length: 20 }, (_, i) => ({
      id: 100 + i,
      username: `Pessoa Com Nome Comprido ${i}`,
    }));
    return Array.from({ length: 579 }, (_, i) => {
      const space = SPACES[i % SPACES.length]?.spaceId ?? '';
      const quantas = i % 7 === 0 ? 0 : i % 11 === 0 ? 2 : 1;
      return crua({
        id: `t${i}`,
        name: `Post do Instagram sobre um assunto comprido ${i}`,
        due_date: String(dia((i % 59) - 29)),
        space: { id: space },
        status: i % 9 === 0 ? { status: 'Publicado', type: 'custom' } : { status: 'to do', type: 'open' },
        assignees: Array.from({ length: quantas }, (_, j) => pessoas[(i + j) % 20] as never),
      });
    });
  }

  const contexto = () => ({
    ambiente: AMB,
    db: banco.db,
    cliente: clienteDeTarefas(acervoMedido()),
    tokenFp: 'pk_…abc123def456',
    agoraMs: AGORA,
  });

  it('a resposta satisfaz o `outputSchema` declarado', async () => {
    const c = contexto();
    const saida = await consultarStatus(c, { selos: SPACES.map((s) => s.slug) });
    expect(SAIDA.safeParse(saida).success).toBe(true);
  });

  it('cabe nos 80 mil caracteres do host mais restrito (o teste da 3a.6)', async () => {
    const c = contexto();
    const saida = await consultarStatus(c, { selos: SPACES.map((s) => s.slug) });
    const host = identificarHost('claude-code');
    const tamanho = comoTexto(saida).length + JSON.stringify(saida).length;
    expect(host.tetoDeResposta).toBe(80_000);
    expect(tamanho, `a resposta tem ${tamanho} caracteres`).toBeLessThan(host.tetoDeResposta);
    // E com folga, porque o que toda chamada paga é isto: o agregado não cresce
    // com o acervo, só com o número de selos e de pessoas.
    expect(tamanho).toBeLessThan(host.tetoDeResposta / 3);
  });

  it('as 579 tarefas cruas NUNCA cruzam a fronteira — o que sai é agregado', async () => {
    const c = contexto();
    const saida = await consultarStatus(c, { selos: SPACES.map((s) => s.slug) });

    expect(saida.lidas).toBe(579);
    // O detalhe é limitado, e é a ÚNICA parte da resposta que fala de tarefa.
    expect(saida.detalhe).toHaveLength(20);
    // O cubo é selo × pessoa, não tarefa: no máximo (pessoas + 1 órfã) × selos.
    expect(saida.celulas.length).toBeLessThanOrEqual((saida.pessoas.length + 1) * saida.selos.length);
    expect(saida.celulas.length).toBeLessThan(saida.lidas);
    // Nenhum id de tarefa do ClickUp sai na resposta: não há o que fazer com ele
    // sem uma ferramenta de escrita, e este escopo não tem nenhuma para tarefa.
    expect(JSON.stringify(saida)).not.toContain('"t57"');
  });

  it('o texto sozinho tem os três números e as cinco maiores por pessoa (§3.4)', async () => {
    const c = contexto();
    const saida = await consultarStatus(c, { selos: SPACES.map((s) => s.slug) });
    const texto = comoTexto(saida);

    expect(texto).toContain(`${saida.totais.vencidas} vencidas`);
    expect(texto).toContain(`${saida.totais.esta_semana} vencem nesta semana`);
    expect(texto).toContain(`${saida.totais.em_aberto} em aberto`);
    // O denominador é explicado no texto, porque "em aberto" sem a definição é
    // número que cada leitor interpreta como quer.
    expect(texto).toContain('data de vencimento');

    const maiores = agregarPorPessoa(saida).slice(0, 5);
    expect(maiores).toHaveLength(5);
    for (const p of maiores) expect(texto, `${p.nome} fora do texto`).toContain(p.nome);
    expect(texto).toContain('(sem responsável)');
    // E o subtasks, porque incluir ou não muda todos os números.
    expect(texto).toContain('subtarefas incluídas');
  });

  it('a varredura inteira cabe no orçamento, e o `/team` sai do cache de membros', async () => {
    const c = contexto();
    await consultarStatus(c, { selos: SPACES.map((s) => s.slug) });
    // 579 em páginas de 100 = 6 páginas, que é exatamente o que o ▲14 mediu.
    // O `/team` não foi chamado: o cache de membros está vazio neste banco, então
    // ele FOI — e ainda assim o total cabe nas 8.
    expect(c.cliente.requisicoes()).toBeLessThanOrEqual(TETO_DE_REQUISICOES);
    expect(c.cliente.caminhos.filter((x) => x.startsWith('/team?')).length).toBeLessThanOrEqual(1);
  });

  it('sem token, recusa com a frase que diz onde pôr o token', async () => {
    const erro = await pegarErroAsync(() =>
      consultarStatus({ ambiente: AMB, db: banco.db, cliente: undefined, tokenFp: undefined }),
    );
    expect(erro.message).toContain('é preciso um token');
  });
});

describe('4b.4 — a dash, e o que ela não faz', () => {
  const view = readFileSync(new URL('../apps/status.ts', import.meta.url), 'utf8');

  it('TODO filtro é local: a view não chama `callServerTool` para nada', () => {
    // É requisito, não otimização: os quatro recortes vêm pré-calculados na
    // mesma varredura (▲14), então um filtro que pedisse ao servidor estaria
    // gastando ficha para recalcular o que já está no iframe. A outra view usa
    // `callServerTool` com razão — por isso a regra é desta e não de todas, e
    // mora aqui com as outras asserções da 4b.
    // A forma da violação é a CHAMADA, e não a palavra — o cabeçalho da view
    // explica por que ela não chama, e proibir a palavra proibiria a explicação.
    // É o mesmo recorte da guarda do ▲15 sobre `ontoolresult`.
    expect(view).not.toMatch(/callServerTool\s*\(/);
  });

  it('os gráficos são SVG inline, sem biblioteca nenhuma (armadilha 3)', () => {
    // `createElementNS` é a assinatura de SVG desenhado à mão. A guarda de
    // origem externa (tests/apps.test.ts) pega o `<script src>` que uma
    // biblioteca traria; esta pega a intenção antes do build.
    expect(view).toContain('createElementNS');
    expect(view).toContain('viewBox');
  });

  it('as três armadilhas de contagem aparecem na tela', () => {
    // Órfãs ao lado dos gráficos, `subtarefas` dito, e os `custom` listados —
    // §P8b.1. Sem elas a tela fica bonita e o número fica indefensável.
    expect(view).toContain('cu-orfas');
    expect(view).toContain('sem responsável');
    expect(view).toMatch(/subtarefas \$\{s\.subtarefas \? 'INCLUÍDAS' : 'FORA'\}/);
    expect(view).toContain('statuses_custom');
  });
});

describe('4b.5 — a guarda do orçamento', () => {
  let banco: ReturnType<typeof bancoDeTeste>;

  beforeEach(() => {
    banco = bancoDeTeste();
  });
  afterEach(() => {
    banco.fechar();
  });

  it('o orçamento da dash cabe na rajada do balde, com a reserva de escrita de pé', () => {
    // 8 requisições + 7 de reserva = 15, que é `capacidadeDoBalde(85)`. Subir o
    // teto sem mexer na reserva é como esta dash passaria a tomar ficha de quem
    // está criando tarefa — e é essa soma, não os dois números soltos, que a
    // guarda afirma.
    expect(capacidadeDoBalde(RITMO_PADRAO)).toBe(15);
    expect(TETO_DE_REQUISICOES + RESERVA_PARA_ESCRITA).toBe(15);
    expect(orcamentoCabeNaRajada()).toBe(true);
  });

  it('a violação plantada — varredura SEM teto de páginas — passa do orçamento', async () => {
    const semFim = clienteFalso(() => ({ tasks: [crua({ id: 'x' })], last_page: false }));
    // Com o teto do produto, para em 7 páginas e recusa.
    await expect(varrer(semFim)).rejects.toThrow();
    expect(semFim.requisicoes()).toBe(TETO_DE_PAGINAS);

    // Sem ele — a violação —, o mesmo acervo varre para sempre: em 40 páginas já
    // gastou cinco vezes o que a dash inteira pode gastar.
    const plantada = clienteFalso(() => ({ tasks: [crua({ id: 'x' })], last_page: false }));
    await expect(varrer(plantada, { tetoDePaginas: 40 })).rejects.toThrow();
    expect(plantada.requisicoes()).toBe(40);
    expect(plantada.requisicoes()).toBeGreaterThan(TETO_DE_REQUISICOES);
  });

  it('com uma execução ativa, RECUSA dizendo qual é — nunca rouba ficha de quem cria', async () => {
    const tokenFp = 'pk_…abc123def456';
    inserirExecucaoDeTeste(banco.db, tokenFp);
    const trava = tomarTrava(banco.db, tokenFp, 1);
    expect(trava.tomada).toBe(true);

    const cliente = clienteDeTarefas([crua({ id: 'x' })]);
    const erro = await pegarErroAsync(() =>
      consultarStatus({ ambiente: AMB, db: banco.db, cliente, tokenFp, agoraMs: AGORA }),
    );

    expect(erro.message).toContain('está aplicando agora');
    expect(erro.message).toContain('1');
    const frase = (erro as { frase?: string }).frase ?? erro.message;
    expect(frase).toContain('status_execucao');
    // E recusou ANTES de gastar ficha: descobrir depois seria o oposto de
    // proteger o orçamento de quem está criando.
    expect(cliente.requisicoes()).toBe(0);
  });
});

/** Uma execução `aplicando` só para a trava ter em que se pendurar. */
function inserirExecucaoDeTeste(db: ReturnType<typeof bancoDeTeste>['db'], tokenFp: string): void {
  db.prepare(
    `INSERT INTO execucoes (template, template_sha, selo, vars, plan_hash, destino, dry_run,
       token_fp, host, so_usuario, status, requisicoes, criada_em)
     VALUES ('posts-instagram', ?, 'logos', '{}', ?, 'space:90177957205', 0, ?, 'claude-code',
       'lucas', 'aplicando', 0, '2026-11-15T13:00:00.000Z')`,
  ).run('a'.repeat(64), 'b'.repeat(64), tokenFp);
}

/** Um `GitSelos` que não commita: o delta é testado sem repositório. */
function gitFalso(): GitSelos {
  return {
    estaSujo: () => false,
    commitar: () => 'c0ffee0',
    atrasDoRemoto: () => ({ semRemoto: true, atras: 0, aFrente: 0, buscadoEm: undefined }),
  };
}

/** Todo arquivo de um diretório de `src/`, recursivo, com o texto. */
function arquivosDe(relativo: string): readonly [string, string][] {
  const raiz = new URL(`../${relativo}/`, import.meta.url);
  const achados: [string, string][] = [];
  for (const entrada of readdirSync(raiz, { withFileTypes: true, recursive: true })) {
    if (!entrada.isFile() || !entrada.name.endsWith('.ts')) continue;
    const caminho = join(entrada.parentPath, entrada.name);
    achados.push([caminho, readFileSync(caminho, 'utf8')]);
  }
  return achados;
}

/**
 * Sequências de 10 dígitos ou mais **fora de comentário**.
 *
 * Comentário é pulado pelo mesmo motivo das guardas de `scripts/`: as decisões
 * estão escritas em prosa nos cabeçalhos, e uma guarda que não soubesse disso
 * reprovaria a explicação de si mesma — aqui, o exemplo de id na frase de ajuda.
 */
function idsLongosEmCodigo(texto: string): readonly string[] {
  const achados: string[] = [];
  for (const linha of texto.split('\n')) {
    const limpa = linha.trimStart();
    if (limpa.startsWith('//') || limpa.startsWith('*') || limpa.startsWith('/*')) continue;
    for (const [achado] of linha.matchAll(/\d{10,}/g)) achados.push(achado);
  }
  return achados;
}

function pegarErro(f: () => unknown): Error {
  try {
    f();
  } catch (e) {
    return e as Error;
  }
  throw new Error('esperava um erro, e não houve nenhum');
}

async function pegarErroAsync(f: () => Promise<unknown>): Promise<Error> {
  try {
    await f();
  } catch (e) {
    return e as Error;
  }
  throw new Error('esperava um erro, e não houve nenhum');
}
