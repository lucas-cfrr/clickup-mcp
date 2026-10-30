/**
 * Fase 4d, a parte pura: **quem é candidata, e por quê**.
 *
 * O que estes testes afirmam não é implementação — é a calibragem de uma
 * ferramenta que notifica gente e não tem desfazer. Cada caso aqui é uma frase
 * que a resposta diz e que, sem teste, deixaria de ser verdade sem ninguém
 * notar: o corte é estrito, sem responsável não é candidata, duas pessoas é um
 * comentário só, subtarefa fica fora, e o eco do hash volta igual.
 *
 * E o caso do fuso, no molde de `tests/fuso.test.ts`: o limite é **dia local**, e
 * fora do fuso pinado o "hoje" de quem está em São Paulo começa em outra hora —
 * então uma tarefa na borda troca de lado. O teste atravessa para um processo
 * filho em outro fuso para provar que a diferença existe, porque a suíte está
 * pinada em `America/Sao_Paulo` (armadilha 4) e aqui nunca a veria.
 */
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { CORTE_PADRAO_DIAS, hashDaCobranca, selecionarVencidas } from '../src/core/clickup/cobranca.ts';
import { corpoDaCobranca, mencaoEcoada, PERGUNTA } from '../src/core/clickup/comentarios.ts';
import type { TarefaDoClickUp } from '../src/core/clickup/tarefas.ts';

/** O relógio fixo, montado por componente para ser o dia local certo (armadilha 4). */
const AGORA = new Date(2026, 10, 15, 10, 0, 0).getTime();

/** Meio-dia local do dia dado de novembro de 2026 — como o produto grava data. */
const dia = (d: number): number => new Date(2026, 10, d, 12, 0, 0).getTime();

function tarefa(partes: Partial<TarefaDoClickUp> & { readonly id: string }): TarefaDoClickUp {
  return {
    nome: `tarefa ${partes.id}`,
    spaceId: '900',
    lista: 'uma lista',
    listaId: '77',
    folderId: '66',
    status: 'to do',
    tipoDeStatus: 'open',
    // Vencida há mais de um mês, para que o padrão da fábrica seja candidata:
    // com `dia(1)` (01/11) ela cairia DENTRO do corte e metade dos casos
    // afirmaria o vazio sem dizer nada.
    venceEmMs: new Date(2026, 9, 1, 12, 0, 0).getTime(),
    ehSubtarefa: false,
    responsaveis: [{ id: 101, nome: 'Lucas Ferreira', username: 'Lucas Ferreira' }],
    ...partes,
  };
}

/**
 * O corte vai **explícito** aqui: é ele que cada caso está afirmando. E o que
 * volta é só `candidatas` — a `semMencao` tem bloco próprio, logo abaixo.
 */
const selecionar = (tarefas: readonly TarefaDoClickUp[], corteDias = 15, subtarefas = false) =>
  selecionarVencidas({ tarefas, agoraMs: AGORA, corteDias, subtarefas }).candidatas;

describe('selecionarVencidas', () => {
  it('o limite é estrito nos dois lados: vencida há exatamente `corte` dias NÃO entra', () => {
    // Hoje é 15/11; corte de 15 dias põe o limite em 31/10. Entra quem vence
    // ANTES dele: 30/10 entra, 31/10 (exatamente 15 dias) não.
    const r = selecionar([
      tarefa({ id: 'antes', venceEmMs: new Date(2026, 9, 30, 12, 0, 0).getTime() }),
      tarefa({ id: 'no-limite', venceEmMs: new Date(2026, 9, 31, 12, 0, 0).getTime() }),
      tarefa({ id: 'depois', venceEmMs: dia(1) }),
    ]);
    expect(r.map((x) => x.taskId)).toEqual(['antes']);
  });

  it('o padrão é 0, e aí entra tudo o que já venceu — menos o que vence HOJE', () => {
    // O padrão mudou de 15 para 0 em 30/10/2026, depois de a primeira rodada
    // real devolver 0 candidatas numa lista com seis tarefas atrasadas. O que
    // este caso fixa é a aritmética do limite estrito: com `corte: 0` o limite é
    // o começo de HOJE, então ontem entra e hoje não — e com `corte: 1` seria
    // ontem que ficaria de fora.
    const tarefas = [
      tarefa({ id: 'ontem', venceEmMs: new Date(2026, 10, 14, 12, 0, 0).getTime() }),
      tarefa({ id: 'hoje', venceEmMs: new Date(2026, 10, 15, 12, 0, 0).getTime() }),
      tarefa({ id: 'amanha', venceEmMs: new Date(2026, 10, 16, 12, 0, 0).getTime() }),
    ];
    expect(CORTE_PADRAO_DIAS).toBe(0);
    expect(selecionar(tarefas, CORTE_PADRAO_DIAS).map((x) => x.taskId)).toEqual(['ontem']);
    expect(selecionar(tarefas, 1).map((x) => x.taskId)).toEqual([]);
  });

  it('o limite não depende da HORA em que a ferramenta rodou', () => {
    const borda = new Date(2026, 9, 30, 12, 0, 0).getTime();
    const comAgora = (agoraMs: number) =>
      selecionarVencidas({
        tarefas: [tarefa({ id: 'x', venceEmMs: borda })],
        agoraMs,
        corteDias: 15,
        subtarefas: false,
      }).candidatas;
    // `agora - corte * 86_400_000` faria o segundo caso cobrar um dia a mais.
    expect(comAgora(new Date(2026, 10, 15, 8, 0, 0).getTime()).map((x) => x.diasVencida)).toEqual(
      comAgora(new Date(2026, 10, 15, 23, 59, 0).getTime()).map((x) => x.diasVencida),
    );
  });

  it('sem responsável fica de fora — não como pulada, porque não há quem cobrar', () => {
    const r = selecionar([tarefa({ id: 'orfa', responsaveis: [] }), tarefa({ id: 'com-gente' })]);
    expect(r.map((x) => x.taskId)).toEqual(['com-gente']);
  });

  it('duas pessoas na mesma tarefa são UMA linha com duas pessoas', () => {
    const r = selecionar([
      tarefa({
        id: 'dupla',
        responsaveis: [
          { id: 101, nome: 'Lucas', username: 'Lucas' },
          { id: 202, nome: 'Emily', username: 'Emily' },
        ],
      }),
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]?.pessoas.map((p) => p.id)).toEqual([101, 202]);
  });

  it('subtarefa fica fora por padrão, e entra quando pedida', () => {
    const tarefas = [tarefa({ id: 'mae' }), tarefa({ id: 'filha', ehSubtarefa: true })];
    expect(selecionar(tarefas).map((x) => x.taskId)).toEqual(['mae']);
    // As duas vencem no mesmo dia, e o desempate é pelo id: a ordem é estável,
    // que é o que faz o teto cortar sempre o mesmo conjunto.
    expect(selecionar(tarefas, 15, true).map((x) => x.taskId)).toEqual(['filha', 'mae']);
  });

  it('a ordem é a mais atrasada primeiro, que é a ordem em que o teto corta', () => {
    const r = selecionar([
      tarefa({ id: 'recente', venceEmMs: dia(1) }),
      tarefa({ id: 'antiga', venceEmMs: new Date(2026, 8, 1, 12, 0, 0).getTime() }),
      tarefa({ id: 'media', venceEmMs: new Date(2026, 9, 1, 12, 0, 0).getTime() }),
    ]);
    expect(r.map((x) => x.taskId)).toEqual(['antiga', 'media']);
  });

  it('responsável sem `username` não é mencionável: a pessoa sai, e a tarefa pode sair', () => {
    // A menção desta fase marca por TEXTO, e o `nome` de quem não tem `username`
    // cai em `id 101` (`comoTarefa`): `@id 101` é comentário publicado — sem
    // `descobrar` — que não marca ninguém. Decisão 5.
    const r = selecionarVencidas({
      tarefas: [
        tarefa({ id: 'so-anonimo', responsaveis: [{ id: 101, nome: 'id 101' }] }),
        tarefa({
          id: 'mista',
          responsaveis: [
            { id: 101, nome: 'id 101' },
            { id: 202, nome: 'Emily', username: 'Emily' },
          ],
        }),
      ],
      agoraMs: AGORA,
      corteDias: 15,
      subtarefas: false,
    });

    // A mista é cobrada, mencionando SÓ quem dá para mencionar.
    expect(r.candidatas.map((x) => x.taskId)).toEqual(['mista']);
    expect(r.candidatas[0]?.pessoas.map((p) => p.username)).toEqual(['Emily']);
    // E a outra não desaparece: ela volta para a borda mostrar como pulada.
    expect(r.semMencao).toEqual([{ taskId: 'so-anonimo', nome: 'tarefa so-anonimo' }]);
  });

  it('`dias_vencida` é a diferença entre começos de dia local', () => {
    const r = selecionar([tarefa({ id: 'x', venceEmMs: new Date(2026, 9, 16, 12, 0, 0).getTime() })]);
    // 16/10 → 15/11 são 30 dias de calendário.
    expect(r[0]?.diasVencida).toBe(30);
  });
});

describe('hashDaCobranca', () => {
  const candidatas = selecionar([
    tarefa({ id: 'a', venceEmMs: new Date(2026, 8, 20, 12, 0, 0).getTime() }),
    tarefa({
      id: 'b',
      venceEmMs: new Date(2026, 8, 21, 12, 0, 0).getTime(),
      responsaveis: [{ id: 9, nome: 'X', username: 'X' }],
    }),
  ]);

  it('a lista não é vazia, senão o resto deste bloco não afirma nada', () => {
    expect(candidatas).toHaveLength(2);
  });

  it('a mesma lista com o mesmo token dá o mesmo hash', () => {
    expect(hashDaCobranca(candidatas, 'fp')).toBe(hashDaCobranca(candidatas, 'fp'));
  });

  it('token diferente, hash diferente — lista revisada com um token não vale para outro', () => {
    expect(hashDaCobranca(candidatas, 'fp')).not.toBe(hashDaCobranca(candidatas, 'outro'));
  });

  it('renomear a tarefa NÃO muda o hash; trocar de responsável muda', () => {
    const renomeada = candidatas.map((c) => ({ ...c, nome: 'outro nome' }));
    expect(hashDaCobranca(renomeada, 'fp')).toBe(hashDaCobranca(candidatas, 'fp'));

    const outraPessoa = candidatas.map((c, i) =>
      i === 0 ? { ...c, pessoas: [{ id: 999, nome: 'Alguém', username: 'Alguém' }] } : c,
    );
    expect(hashDaCobranca(outraPessoa, 'fp')).not.toBe(hashDaCobranca(candidatas, 'fp'));
  });

  it('data de vencimento nova muda o hash: não é mais a tarefa que foi revisada', () => {
    const reagendada = candidatas.map((c, i) => (i === 0 ? { ...c, venceEmMs: dia(2) } : c));
    expect(hashDaCobranca(reagendada, 'fp')).not.toBe(hashDaCobranca(candidatas, 'fp'));
  });
});

describe('corpoDaCobranca', () => {
  const corpo = (pessoas: readonly { id: number; nome: string; username: string }[]) =>
    corpoDaCobranca(pessoas) as {
      comment: { text: string; type?: string }[];
      notify_all: boolean;
    };

  it('é a variante `tag`: bloco de menção com o `@` mais o nome, e `type: tag`', () => {
    const c = corpo([{ id: 101384092, nome: 'Lucas Ferreira', username: 'Lucas Ferreira' }]);
    expect(c.comment[0]).toEqual({ text: '@Lucas Ferreira', type: 'tag' });
    expect(c.comment[1]).toEqual({ text: PERGUNTA });
    expect(c.notify_all).toBe(false);
  });

  it('o id da pessoa NÃO vai no corpo: nesta variante a marcação é pelo texto', () => {
    // Consequência escrita, não descuido: a `tag` marca pelo nome, e o id só
    // existe no registro local. Quem decide se a pessoa certa é marcada é o
    // `username` que veio da varredura.
    expect(
      JSON.stringify(corpo([{ id: 101384092, nome: 'Lucas Ferreira', username: 'Lucas Ferreira' }])),
    ).not.toContain('101384092');
  });

  it('NÃO manda `assignee`: é campo não medido junto com os blocos', () => {
    const c = corpo([{ id: 1, nome: 'A', username: 'A' }]) as unknown as Record<string, unknown>;
    expect(Object.keys(c)).not.toContain('assignee');
  });

  it('NÃO manda `comment_text`: mandar os dois duplicou a frase na medição', () => {
    const c = corpo([{ id: 1, nome: 'A', username: 'A' }]) as unknown as Record<string, unknown>;
    expect(Object.keys(c)).not.toContain('comment_text');
  });

  it('duas pessoas são dois blocos de menção no MESMO comentário', () => {
    const c = corpo([
      { id: 1, nome: 'A', username: 'A' },
      { id: 2, nome: 'B', username: 'B' },
    ]);
    expect(c.comment.map((b) => b.text)).toEqual(['@A', ', ', '@B', PERGUNTA]);
  });
});

describe('mencaoEcoada', () => {
  it('sem blocos para olhar é `undefined` — "não conferido" não é "não resolveu"', () => {
    expect(mencaoEcoada(undefined, ['@A'])).toBeUndefined();
    expect(mencaoEcoada([], ['@A'])).toBeUndefined();
  });

  it('bloco `tag` com o mesmo texto é `true`; texto comum é `false`', () => {
    expect(mencaoEcoada([{ text: '@A', type: 'tag' }], ['@A'])).toBe(true);
    // É ESTE o caso que a função existe para pegar: a menção que volta sem
    // `type` e sem `attributes` virou texto, e morreria em silêncio.
    expect(mencaoEcoada([{ text: '@A' }], ['@A'])).toBe(false);
  });

  it('a outra forma medida (`attributes.advanced`) também conta como menção', () => {
    const avancado = { text: '@A', attributes: { advanced: { id: '1', type: 'user' } } };
    expect(mencaoEcoada([avancado], ['@A'])).toBe(true);
  });

  it('metade das menções voltando é `false`, não `true`', () => {
    expect(mencaoEcoada([{ text: '@A', type: 'tag' }], ['@A', '@B'])).toBe(false);
  });
});

/**
 * O caso que **reprova fora do fuso pinado**, e pelo motivo do fuso.
 *
 * A tarefa vence 30 minutos depois da meia-noite de 31/10 em São Paulo. Com
 * corte de 15 dias e hoje 15/11, o limite local é o começo do dia 31/10: em São
 * Paulo ela vence DEPOIS do limite, por meia hora, e não é cobrada. Num fuso
 * **atrás** o mesmo instante ainda é o dia 30/10, e aí ela entra. O que o teste
 * afirma é que o resultado **depende** do fuso — é por isso que o fuso é pinado,
 * e sem a asserção a paridade reprovaria com cara de bug de cálculo.
 *
 * O fuso do filho vai pelo `env` do `spawnSync`, nunca na linha de comando: a
 * guarda de `.claude/hooks/antes-de-rodar.mjs` recusa a suíte rodada fora do
 * fuso pinado, e é ela que está certa.
 */
describe('o corte é dia LOCAL (armadilha 4)', () => {
  const noFuso = (fuso: string): string[] => {
    const r = spawnSync(
      'node',
      [
        '--experimental-strip-types',
        '-e',
        "import('./src/core/clickup/cobranca.ts').then((m) => {" +
          'const vence = Date.parse("2026-10-31T03:30:00.000Z");' +
          'const agora = new Date(2026, 10, 15, 10, 0, 0).getTime();' +
          'const t = { id: "borda", nome: "borda", spaceId: "900", lista: "l", listaId: "1",' +
          ' folderId: "", status: "to do", tipoDeStatus: "open", venceEmMs: vence,' +
          ' ehSubtarefa: false, responsaveis: [{ id: 1, nome: "A", username: "A" }] };' +
          'const r = m.selecionarVencidas({ tarefas: [t], agoraMs: agora, corteDias: 15, subtarefas: false });' +
          'process.stdout.write(JSON.stringify(r.candidatas.map((x) => x.taskId)));' +
          '})',
      ],
      {
        cwd: new URL('..', import.meta.url).pathname,
        env: { ...process.env, TZ: fuso },
        encoding: 'utf8',
      },
    );
    if (r.status !== 0) throw new Error(`o filho em ${fuso} falhou: ${r.stderr}`);
    return JSON.parse(r.stdout) as string[];
  };

  it('em São Paulo a tarefa da borda NÃO é cobrada; num fuso atrás, é', () => {
    expect(noFuso('America/Sao_Paulo')).toEqual([]);
    expect(noFuso('America/Los_Angeles')).toEqual(['borda']);
  });
});
