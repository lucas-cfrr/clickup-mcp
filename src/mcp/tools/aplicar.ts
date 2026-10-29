import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { aplicarPlano } from '../../core/aplicar.ts';
import { type Balde, RITMO_PADRAO } from '../../core/clickup/balde.ts';
import type { ClienteClickUp } from '../../core/clickup/client.ts';
import { ErroEsperado, ehErroEsperado } from '../../core/erros.ts';
import { comoDuracao, custoDoPlano } from '../../core/plano/custo.ts';
import type { Ambiente } from '../../core/ambiente.ts';
import { type Destino, exigirDestinoPermitido } from '../../core/plano/destino.ts';
import { COMO_RESOLVER_O_DESTINO, destinoPadrao } from '../../core/selos/destinos.ts';
import { planHash } from '../../core/plano/hash.ts';
import { montarPlano } from '../../core/plano/montar.ts';
import { enumerarNos, NO_DA_LISTA, noDaTarefa } from '../../core/plano/node_id.ts';
import {
  acompanhar,
  esperarExecucao,
  ESPERA_MAXIMA_S,
  ESPERA_PADRAO_S,
  segundosDeEspera,
} from '../../core/execucoes-ativas.ts';
import { abrirExecucao, registroDe } from '../../core/registro.ts';
import { paraIso } from '../../core/template/datas.ts';
import type { Template } from '../../core/template/parse.ts';
import type { Plano } from '../../core/template/plano.ts';
import { tomarTrava, travaAtual } from '../../core/trava.ts';
import { ONDE_POR_O_TOKEN } from '../../lib/config.ts';
import { logger } from '../../lib/logger.ts';

export const SAIDA_APLICAR = z.object({
  execucao_id: z.number().optional(),
  iniciada: z.boolean(),
  /** A execução terminou dentro da espera desta chamada? */
  terminou: z.boolean(),
  esperou_segundos: z.number(),
  destino: z.string(),
  /** `argumento`, `destinos de '<selo>'` ou `space_padrao de '<selo>'`. */
  destino_origem: z.string(),
  lista: z.string(),
  requisicoes_previstas: z.number(),
  estimativa: z.string(),
  na_fila_atras_de: z.number().optional(),
  motivo: z.string().optional(),
});

export const SAIDA_STATUS = z.object({
  execucao_id: z.number(),
  status: z.string(),
  /** Quanto esta chamada esperou, e se a espera viu o fim. */
  esperou_segundos: z.number().optional(),
  terminou_na_espera: z.boolean().optional(),
  template: z.string(),
  selo: z.string(),
  destino: z.string(),
  requisicoes: z.number(),
  requisicoes_previstas: z.number().optional(),
  escritas_ok: z.number(),
  escritas_com_erro: z.number(),
  escritas_incertas: z.number(),
  restante: z.string().optional(),
  criada_em: z.string(),
  terminada_em: z.string().optional(),
  lista_criada: z.string().optional(),
  problemas: z.array(z.string()),
});

export type SaidaDeAplicar = z.infer<typeof SAIDA_APLICAR>;
export type SaidaDeStatus = z.infer<typeof SAIDA_STATUS>;

export interface Contexto {
  /** Onde o cadastro, os templates e a allowlist moram — resolvido na borda (▲1). */
  readonly ambiente: Ambiente;
  readonly db: DatabaseSync;
  readonly cliente: ClienteClickUp | undefined;
  readonly balde: Balde | undefined;
  readonly tokenFp: string | undefined;
  readonly host?: string | undefined;
  /**
   * Onde o trabalho de segundo plano é entregue. O padrão solta a promessa (é o
   * §8.4: a ferramenta responde na hora), e a suíte passa um coletor para poder
   * **esperar o fim** — sem essa costura, testar uma execução assíncrona seria
   * dormir e torcer.
   */
  readonly agendar?: ((trabalho: Promise<unknown>) => void) | undefined;
  /**
   * O `AbortSignal` da chamada, que o SDK entrega ao handler. É o que faz a
   * espera morrer junto com a conversa em vez de ficar pendurada.
   */
  readonly signal?: AbortSignal | undefined;
  /** Para a suíte: substitui o `setTimeout` da espera. */
  readonly dormir?: ((ms: number) => Promise<void>) | undefined;
}

const soltar = (trabalho: Promise<unknown>): void => void trabalho;

/** A execução ainda está em voo, segundo o registro? */
function estaRodando(db: DatabaseSync, execucaoId: number): boolean {
  const linha = db.prepare('SELECT status FROM execucoes WHERE id = ?').get(execucaoId) as unknown as
    | { status: string }
    | undefined;
  return linha?.status === 'aplicando' || linha?.status === 'planejada';
}

/**
 * Cria de verdade. **Devolve na hora** o `execucao_id` e segue em segundo plano
 * (§8.4): uma execução de `posts-instagram` leva ~1m30s, e nenhum host espera
 * isso numa chamada de ferramenta.
 *
 * Três guardas antes de escrever a primeira linha, na ordem em que custam menos:
 *
 * 1. **token** — sem ele a escrita é impossível, e a frase diz onde pôr;
 * 2. **`plan_hash`** — o plano é remontado aqui e o hash tem de bater. É o que
 *    garante que **o que foi revisado é o que vai ser criado** (§4.2): template
 *    editado, grade mexida ou outro token mudam o hash;
 * 3. **destino na allowlist** — sem `CLICKUP_WRITE_SCOPE`, só o space de testes.
 */
export async function aplicar(
  c: Contexto,
  args: {
    readonly template: string;
    /**
     * Ausente, vale o padrão do cadastro: o `destinos[<template>]` do selo e,
     * sem ele, o `space_padrao`. Presente, ganha do padrão.
     */
    readonly destino?: string | undefined;
    readonly plan_hash: string;
    /** §10.1: `aplicar` exige confirmação explícita, além do hash. */
    readonly confirmar?: boolean | undefined;
    readonly selo?: string | undefined;
    readonly vars?: Readonly<Record<string, string | number | boolean>> | undefined;
    readonly start?: string | undefined;
    /**
     * Quantos segundos esperar pelo fim, **dentro desta chamada**. O padrão
     * resolve quatro dos cinco templates numa chamada só; `0` devolve na hora.
     */
    readonly aguardar_segundos?: number | undefined;
  },
): Promise<SaidaDeAplicar> {
  if (!c.cliente || !c.tokenFp) {
    throw new ErroEsperado('para criar no ClickUp é preciso um token.', ONDE_POR_O_TOKEN);
  }

  // O §10.1 pede `confirmar: true` ALÉM do hash, e não é redundância: o hash
  // prova que o plano é o revisado, e a confirmação prova que alguém quis
  // criar. Um modelo que encadeia `planejar` → `aplicar` sozinho tem o hash em
  // mãos; o que ele não tem é a intenção de quem pediu.
  if (args.confirmar !== true) {
    throw new ErroEsperado(
      'esta chamada CRIA coisas no ClickUp, e exige `confirmar: true`.',
      'Rode `planejar` primeiro, confira o custo e as tarefas, e então repita com confirmar: true.',
    );
  }

  const {
    plano,
    slug,
    sha,
    selo,
    start,
    hoje: diaDeHoje,
    variaveis,
  } = montarPlano({
    ambiente: c.ambiente,
    ...args,
  });

  // O destino vem do argumento ou do cadastro, nesta ordem — e o padrão **não**
  // atalha a allowlist: o valor resolvido passa pela mesma guarda do digitado.
  //
  // A resolução é depois do `montarPlano` porque é ele que diz qual selo e qual
  // template a chamada quis dizer (`logos` e `Logos` são o mesmo selo, §4.3), e
  // o padrão é cadastrado por slug. Continua **antes** da conferência de hash:
  // destino fora da allowlist tem de ser a recusa que aparece, não a frase do
  // hash, que acusaria o template errado.
  const padrao = selo === undefined ? undefined : destinoPadrao(c.ambiente, selo, slug);
  const bruto = args.destino ?? padrao?.bruto;
  if (bruto === undefined) {
    throw new ErroEsperado(
      `não há destino para aplicar '${slug}'${selo === undefined ? '' : ` no selo '${selo}'`}.`,
      COMO_RESOLVER_O_DESTINO,
    );
  }
  const destino = exigirDestinoPermitido(c.ambiente, bruto);
  const destinoOrigem = args.destino === undefined ? (padrao?.origem ?? 'argumento') : 'argumento';

  const hashDeAgora = planHash(plano, c.tokenFp);
  if (args.plan_hash !== hashDeAgora) {
    throw new ErroEsperado(
      'o `plan_hash` não corresponde ao plano de agora.',
      'Alguma coisa mudou entre o planejar e o aplicar: o template, a grade do selo, as variáveis, ' +
        'a data base — ou o token é outro. Rode `planejar` de novo, confira, e use o hash novo. ' +
        'Esta recusa é o que garante que o que foi revisado é o que vai ser criado.',
    );
  }

  const custo = custoDoPlano(plano, c.balde?.ritmoPorMinuto, destino.tipo === 'list');
  const previsto = `${custo.requisicoes}`;
  const comum = {
    destino: `${destino.tipo}:${destino.id}`,
    destino_origem: destinoOrigem,
    lista: String(plano.list['name']),
    requisicoes_previstas: custo.requisicoes,
    estimativa: custo.estimativa,
  };

  const r = await executarPlano(c, {
    plano,
    destino,
    aguardarSegundos: args.aguardar_segundos,
    previsto,
    procedencia: {
      template: args.template,
      templateSha: sha,
      selo: selo ?? '(sem selo)',
      // O `start` **e o `today`** entram no `vars` gravado, e não é detalhe: sem
      // eles, remontar o plano a partir da procedência usa HOJE, o hash nunca
      // bate e a retomada fica permanentemente quebrada. Foi defeito antes de
      // ser comentário — e o `today` era a metade que faltava: o `buildPlan`
      // injeta `{{today}}` do relógio, então um template que o use no nome
      // remonta diferente no dia seguinte e `retomar_execucao` recusa para
      // sempre acusando um template que ninguém tocou.
      vars: JSON.stringify({
        ...variaveis,
        start: { valor: paraIso(start), origem: 'argumento' },
        today: { valor: paraIso(diaDeHoje), origem: 'argumento' },
      }),
      planHash: hashDeAgora,
    },
  });

  return { ...comum, ...r };
}

/** O que a execução precisa saber da procedência, para gravar a linha de `execucoes`. */
export interface Procedencia {
  readonly template: string;
  readonly templateSha: string;
  readonly selo: string;
  readonly vars: string;
  readonly planHash: string;
  /** A espec de uma execução avulsa, em JSON canônico (fase 4c). */
  readonly espec?: string | undefined;
}

/** O resultado da máquina de execução, sem os campos que cada ferramenta acrescenta. */
export interface ExecucaoIniciada {
  readonly iniciada: boolean;
  readonly terminou: boolean;
  readonly esperou_segundos: number;
  readonly execucao_id?: number | undefined;
  readonly na_fila_atras_de?: number | undefined;
  readonly motivo?: string | undefined;
}

/**
 * **A máquina de execução, uma só.** Trava, abre o registro, aplica em segundo
 * plano, acompanha e espera.
 *
 * Ela era o corpo do `aplicar`, e saiu de lá quando `planejar_avulso` passou a
 * escrever também (fase 4c). O motivo de extrair em vez de copiar não é
 * elegância: são **cinco invariantes** que só valem se as duas ferramentas
 * fizerem a mesma coisa na mesma ordem — uma execução ativa por token, a trava
 * liberada mesmo quando o `aplicarPlano` estoura, a falha fora do previsto
 * virando item de registro (e não só log), a espera dentro da chamada, e o
 * `acompanhar` que a espera escuta. Uma segunda cópia erra uma delas, e o modo
 * de falha é trava órfã: nenhuma execução começa mais, e nada diz por quê.
 */
export async function executarPlano(
  c: Contexto,
  args: {
    readonly plano: Plano;
    readonly destino: Destino;
    readonly procedencia: Procedencia;
    readonly aguardarSegundos?: number | undefined;
    /** Só para o log. */
    readonly previsto?: string | undefined;
  },
): Promise<ExecucaoIniciada> {
  if (!c.cliente || !c.tokenFp) {
    throw new ErroEsperado('para criar no ClickUp é preciso um token.', ONDE_POR_O_TOKEN);
  }

  // Uma execução ativa por token (§8.6). A segunda NÃO começa: num servidor
  // stdio, esperar dois minutos dentro de uma chamada de ferramenta estoura o
  // tempo do host. Então ela recusa DIZENDO atrás de quem está e quanto falta.
  const ocupada = travaAtual(c.db, c.tokenFp);
  if (ocupada !== undefined) {
    const falta = restanteDe(c.ambiente, c.db, ocupada.execucaoId, c.balde?.ritmoPorMinuto);
    return {
      iniciada: false,
      terminou: false,
      esperou_segundos: 0,
      na_fila_atras_de: ocupada.execucaoId,
      motivo:
        `há uma execução ativa (#${ocupada.execucaoId}${falta ? `, ~${falta} restantes` : ''}) com este token, ` +
        'e duas dividiriam o mesmo teto de 100 requisições por minuto — as duas ficariam lentas e ' +
        'nenhuma estimativa valeria. Acompanhe com `status_execucao` e aplique esta quando aquela terminar.',
    };
  }

  const registro = abrirExecucao(c.db, {
    template: args.procedencia.template,
    templateSha: args.procedencia.templateSha,
    ...(args.procedencia.espec === undefined ? {} : { espec: args.procedencia.espec }),
    selo: args.procedencia.selo,
    vars: args.procedencia.vars,
    planHash: args.procedencia.planHash,
    destino: `${args.destino.tipo}:${args.destino.id}`,
    dryRun: false,
    tokenFp: c.tokenFp,
    ...(c.host === undefined ? {} : { host: c.host }),
    soUsuario: process.env['USER'] ?? undefined,
  });

  const trava = tomarTrava(c.db, c.tokenFp, registro.execucaoId);
  if (!trava.tomada) {
    // Corrida com outro processo entre a leitura e a tomada: perder aqui é
    // normal, e o certo é recusar como no caminho acima.
    registro.finalizar('falhou');
    return {
      iniciada: false,
      terminou: false,
      esperou_segundos: 0,
      na_fila_atras_de: trava.execucaoId,
      motivo: `outra execução (#${trava.execucaoId}) tomou a vez neste instante. Tente de novo em seguida.`,
    };
  }

  const cliente = c.cliente;
  const balde = c.balde;

  // Segundo plano DENTRO do processo (§8.4): o host mantém o processo vivo
  // enquanto a conversa existe, e se ele morrer no meio, `retomar_execucao`
  // continua de onde parou — é caminho normal, não exceção (§8.5).
  const trabalho = aplicarPlano({
    cliente,
    plano: args.plano,
    destino: args.destino,
    registro,
    ...(balde === undefined ? {} : { fichas: () => balde.fichas() }),
  })
    .catch((erro: unknown) => {
      logger.error(
        { erro: erro instanceof Error ? erro.message : String(erro) },
        'execução falhou fora do previsto',
      );
      registro.item({
        nodeId: 'execucao',
        verbo: 'POST',
        caminho: '(interno)',
        estado: 'erro',
        erro: ehErroEsperado(erro) ? erro.frase : String(erro),
      });
      registro.finalizar('falhou');
    })
    .finally(() => trava.liberar());

  // Duas entregas da mesma promessa, e as duas importam: `acompanhar` é o que a
  // espera escuta para acordar no instante do fim, e `agendar` é a costura que a
  // suíte usa para poder aguardar o segundo plano.
  acompanhar(registro.execucaoId, trabalho);
  (c.agendar ?? soltar)(trabalho);

  logger.info(
    { execucao: registro.execucaoId, previsto: args.previsto },
    'execução iniciada em segundo plano',
  );

  // A espera acontece AQUI, dentro da chamada. É o que tira o `sleep` do
  // caminho: quem chama não precisa de primitiva de espera do host.
  const segundos = segundosDeEspera(args.aguardarSegundos);
  if (segundos > 0) {
    await esperarExecucao({
      db: c.db,
      execucaoId: registro.execucaoId,
      segundos,
      signal: c.signal,
      ...(c.dormir === undefined ? {} : { dormir: c.dormir }),
    });
  }

  return {
    iniciada: true,
    execucao_id: registro.execucaoId,
    terminou: !estaRodando(c.db, registro.execucaoId),
    esperou_segundos: segundos,
  };
}

/**
 * `folder:901802… (destinos de 'logos')` — a origem vai no texto, e não só no
 * estruturado, porque o texto é o contrato de quem não tem app (§3.4): num
 * `aplicar` sem `destino`, é a única frase que diz onde a lista nasceu.
 */
function ondeNasceu(s: SaidaDeAplicar): string {
  return `${s.destino} (${s.destino_origem})`;
}

export function textoDeAplicar(s: SaidaDeAplicar): string {
  if (!s.iniciada) {
    return [
      `NÃO iniciada: ${s.motivo}`,
      '',
      `O plano continua válido: ${s.lista} em ${ondeNasceu(s)}, ${s.requisicoes_previstas} requisições ` +
        `(~${s.estimativa}).`,
    ].join('\n');
  }

  if (s.terminou) {
    return [
      `Execução #${s.execucao_id} TERMINOU, dentro desta chamada (esperou ${s.esperou_segundos}s).`,
      `${s.lista} em ${ondeNasceu(s)}: ${s.requisicoes_previstas} requisições previstas.`,
      '',
      `Chame \`status_execucao\` (execucao_id: ${s.execucao_id}) para o resultado de cada escrita.`,
    ].join('\n');
  }

  return [
    `Execução #${s.execucao_id} começou e AINDA está rodando (esperei ${s.esperou_segundos}s).`,
    `${s.lista} em ${ondeNasceu(s)}: ${s.requisicoes_previstas} requisições, ~${s.estimativa} no total.`,
    '',
    // A instrução é explícita de propósito: sem dizer COMO esperar, quem chama
    // inventa — e o que se inventa é `sleep` no shell, que não espera nada.
    `Para esperar o resto, chame \`status_execucao\` com ` +
      `{ execucao_id: ${s.execucao_id}, aguardar_segundos: ${ESPERA_PADRAO_S} }. A espera acontece ` +
      'dentro da chamada e devolve no instante em que a execução termina — **não** use `sleep`.',
  ].join('\n');
}

interface LinhaDaExecucao {
  id: number;
  template: string;
  selo: string;
  destino: string;
  status: string;
  requisicoes: number;
  criada_em: string;
  terminada_em: string | null;
}

/**
 * O progresso, contando **requisições** (§8.4) — e **sem gastar ficha do
 * ClickUp**: tudo sai do registro local.
 */
export async function statusExecucao(
  c: Contexto,
  execucaoId: number,
  aguardarSegundos?: number,
): Promise<SaidaDeStatus> {
  // A espera vem ANTES da leitura, e com o prazo acabando ela lê o estado de
  // agora — nunca o de quando a chamada entrou.
  const segundos = segundosDeEspera(aguardarSegundos);
  let fim: 'terminou' | 'prazo' | 'cancelado' | 'nao-estava-rodando' | undefined;
  if (segundos > 0) {
    fim = await esperarExecucao({
      db: c.db,
      execucaoId,
      segundos,
      signal: c.signal,
      ...(c.dormir === undefined ? {} : { dormir: c.dormir }),
    });
  }

  const linha = c.db
    .prepare(
      'SELECT id, template, selo, destino, status, requisicoes, criada_em, terminada_em FROM execucoes WHERE id = ?',
    )
    .get(execucaoId) as unknown as LinhaDaExecucao | undefined;

  if (linha === undefined) {
    throw new ErroEsperado(
      `não há execução #${execucaoId} no registro.`,
      'Use `minhas_execucoes` para ver as que existem.',
    );
  }

  const contagem = c.db
    .prepare(`SELECT estado, COUNT(*) AS n FROM execucao_itens WHERE execucao_id = ? GROUP BY estado`)
    .all(execucaoId) as unknown as { estado: string; n: number }[];
  const por = (estado: string) => contagem.find((x) => x.estado === estado)?.n ?? 0;

  const lista = c.db
    .prepare(
      "SELECT clickup_id FROM execucao_itens WHERE execucao_id = ? AND node_id = 'list' AND estado = 'ok'",
    )
    .get(execucaoId) as unknown as { clickup_id: string } | undefined;

  const problemas = (
    c.db
      .prepare(
        `SELECT corpo_resumo, erro FROM execucao_itens
          WHERE execucao_id = ? AND estado <> 'ok' ORDER BY seq LIMIT 10`,
      )
      .all(execucaoId) as unknown as { corpo_resumo: string | null; erro: string | null }[]
  ).map((p) => `${p.corpo_resumo ?? '(sem rótulo)'}: ${p.erro ?? 'sem detalhe'}`);

  const listaDaExecucao =
    lista?.clickup_id ??
    (linha.destino.trim().startsWith('list:') ? linha.destino.trim().slice('list:'.length) : undefined);

  const previstas = previstasDe(c.ambiente, c.db, execucaoId);
  const restante =
    linha.status === 'aplicando' && previstas !== undefined
      ? comoDuracao(
          Math.max(
            0,
            Math.ceil(((previstas - linha.requisicoes) / (c.balde?.ritmoPorMinuto ?? RITMO_PADRAO)) * 60),
          ),
        )
      : undefined;

  return {
    execucao_id: linha.id,
    status: linha.status,
    ...(segundos > 0 ? { esperou_segundos: segundos, terminou_na_espera: fim === 'terminou' } : {}),
    template: linha.template,
    selo: linha.selo,
    destino: linha.destino,
    requisicoes: linha.requisicoes,
    ...(previstas === undefined ? {} : { requisicoes_previstas: previstas }),
    escritas_ok: por('ok'),
    escritas_com_erro: por('erro'),
    escritas_incertas: por('incerto'),
    ...(restante === undefined ? {} : { restante }),
    criada_em: linha.criada_em,
    ...(linha.terminada_em === null ? {} : { terminada_em: linha.terminada_em }),
    // Com destino `list:<id>` não há nó de lista criada, e a lista é a do
    // destino: dizer o id dela é o que faz a resposta apontar para onde as
    // tarefas foram, em vez de omitir o campo e parecer que não foram a lugar
    // nenhum.
    ...(listaDaExecucao === undefined ? {} : { lista_criada: listaDaExecucao }),
    problemas,
  };
}

export function textoDeStatus(s: SaidaDeStatus): string {
  const linhas = [
    `Execução #${s.execucao_id} — ${s.status}: ${s.requisicoes}` +
      `${s.requisicoes_previstas === undefined ? '' : `/${s.requisicoes_previstas}`} requisições` +
      `${s.restante === undefined ? '' : `, ~${s.restante} restantes`}.`,
    `${s.template}${s.selo === '(sem selo)' ? '' : ` × ${s.selo}`} em ${s.destino}` +
      `${s.lista_criada === undefined ? '' : ` — lista ${s.lista_criada}`}`,
    `Escritas: ${s.escritas_ok} ok, ${s.escritas_com_erro} com erro, ${s.escritas_incertas} incerta(s).`,
  ];
  if (s.escritas_incertas > 0) {
    linhas.push(
      'As incertas podem ter acontecido do outro lado. `retomar_execucao` reconcilia com uma leitura ' +
        'da lista antes de decidir criar — não repita cegamente.',
    );
  }
  if (s.status === 'aplicando') {
    linhas.push(
      '',
      `Ainda rodando. Para esperar, chame de novo com { execucao_id: ${s.execucao_id}, ` +
        `aguardar_segundos: ${ESPERA_PADRAO_S} } (máximo ${ESPERA_MAXIMA_S}) — a espera é dentro da ` +
        'chamada e acorda no fim da execução. Não use `sleep`.',
    );
  }
  if (s.problemas.length > 0) linhas.push('', 'Problemas:', ...s.problemas.map((p) => `  ${p}`));
  return linhas.join('\n');
}

/**
 * O plano de uma execução antiga, remontado da procedência — **um lugar só**.
 *
 * Duas procedências, e é a coluna `espec` que decide qual: execução de template
 * remonta pelo slug mais as `vars` (o arquivo é a fonte), e execução **avulsa**
 * (fase 4c) remonta pela espec guardada, porque não existe arquivo a reler. Era
 * tentador deixar cada chamador escolher; o problema é que a retomada e a
 * contagem de previstas precisam remontar o MESMO plano — se divergirem, a
 * retomada recusa com "o plano não é mais o mesmo" e a frase acusa o template,
 * nunca a causa.
 */
function remontarDaProcedencia(
  ambiente: Ambiente,
  linha: { template: string; selo: string; vars: string; espec: string | null },
): ReturnType<typeof montarPlano> {
  const vars = JSON.parse(linha.vars) as Record<string, { valor: string }>;
  const comuns = {
    ambiente,
    ...(linha.selo === '(sem selo)' ? {} : { selo: linha.selo }),
    vars: Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, v.valor])),
    ...(vars['start']?.valor === undefined ? {} : { start: vars['start'].valor }),
    // O `today` gravado volta como o dia do render. Execução antiga, de antes de
    // ele ser gravado, cai no relógio — que é o comportamento que ela já tinha.
    ...(vars['today']?.valor === undefined ? {} : { hoje: vars['today'].valor }),
  };

  return linha.espec === null
    ? montarPlano({ ...comuns, template: linha.template })
    : montarPlano({ ...comuns, espec: JSON.parse(linha.espec) as Template });
}

/** As requisições previstas, remontando o plano a partir da procedência. */
function previstasDe(ambiente: Ambiente, db: DatabaseSync, execucaoId: number): number | undefined {
  const linha = db
    .prepare('SELECT template, selo, vars, destino, espec FROM execucoes WHERE id = ?')
    .get(execucaoId) as unknown as
    | { template: string; selo: string; vars: string; destino: string; espec: string | null }
    | undefined;
  if (linha === undefined) return undefined;
  try {
    const { plano } = remontarDaProcedencia(ambiente, linha);
    // O destino decide se a lista e os status contam: com `list:<id>` eles não
    // existem no plano, e contá-los faria o progresso parar em 98% para sempre.
    return enumerarNos(plano, linha.destino.trim().startsWith('list:')).length;
  } catch {
    // Template mudou desde a execução: a contagem não vale mais, e inventar um
    // número seria pior que não ter.
    return undefined;
  }
}

function restanteDe(
  ambiente: Ambiente,
  db: DatabaseSync,
  execucaoId: number,
  ritmo = RITMO_PADRAO,
): string | undefined {
  const linha = db.prepare('SELECT requisicoes FROM execucoes WHERE id = ?').get(execucaoId) as unknown as
    | { requisicoes: number }
    | undefined;
  const previstas = previstasDe(ambiente, db, execucaoId);
  if (linha === undefined || previstas === undefined) return undefined;
  return comoDuracao(Math.max(0, Math.ceil(((previstas - linha.requisicoes) / ritmo) * 60)));
}

export const SAIDA_RETOMAR = z.object({
  execucao_id: z.number(),
  iniciada: z.boolean(),
  reconciliados: z.number(),
  ja_criados: z.number(),
  faltando: z.number(),
  requisicoes_de_reconciliacao: z.number(),
  motivo: z.string().optional(),
});

export type SaidaDeRetomar = z.infer<typeof SAIDA_RETOMAR>;

/**
 * Tarefa 3b.5: continuar de onde parou, **sem duplicar nada**.
 *
 * Num MCP local isto é caminho normal, não exceção: fechar o host mata o
 * processo (§2.4, §8.5). A retomada tem três passos, e o do meio é o que custa
 * uma requisição e paga por si:
 *
 * 1. **Replaneja** e confere o `plan_hash`. Se o template ou a grade mudaram, o
 *    plano é outro — retomar com ele criaria uma mistura dos dois.
 * 2. **Reconcilia os `incerto`** com **uma** leitura da lista. Um `POST` que
 *    falhou por tempo ou 5xx pode ter funcionado do outro lado (§8.8), e repetir
 *    cegamente é como se duplica. A leitura casa por nome **e pela tarefa mãe**,
 *    que é o que distingue `LP Box/Copy` de `LP Combo/Copy`.
 * 3. **Aplica**, pulando todo nó que já tem `clickup_id`.
 */
export async function retomar(c: Contexto, execucaoId: number): Promise<SaidaDeRetomar> {
  if (!c.cliente || !c.tokenFp) {
    throw new ErroEsperado('para retomar uma execução é preciso um token.', ONDE_POR_O_TOKEN);
  }

  const linha = c.db
    .prepare(
      'SELECT template, selo, vars, plan_hash, destino, token_fp, status, espec, criada_em ' +
        'FROM execucoes WHERE id = ?',
    )
    .get(execucaoId) as unknown as
    | {
        template: string;
        selo: string;
        vars: string;
        plan_hash: string;
        destino: string;
        token_fp: string;
        status: string;
        espec: string | null;
        criada_em: string;
      }
    | undefined;

  if (linha === undefined) {
    throw new ErroEsperado(`não há execução #${execucaoId} no registro.`, 'Use `minhas_execucoes`.');
  }
  if (linha.token_fp !== c.tokenFp) {
    throw new ErroEsperado(
      `a execução #${execucaoId} foi feita com outro token (${linha.token_fp}).`,
      'Retomar com token diferente criaria com outro autor e, possivelmente, em outro alcance.',
    );
  }
  if (linha.status === 'concluida') {
    return {
      execucao_id: execucaoId,
      iniciada: false,
      reconciliados: 0,
      ja_criados: 0,
      faltando: 0,
      requisicoes_de_reconciliacao: 0,
      motivo: 'esta execução está concluída: não há o que retomar.',
    };
  }

  const { plano } = remontarDaProcedencia(c.ambiente, linha);

  const hashDeAgora = planHash(plano, c.tokenFp);
  if (hashDeAgora !== linha.plan_hash) {
    throw new ErroEsperado(
      `o plano de #${execucaoId} não é mais o mesmo: o template, a grade do selo ou as variáveis mudaram.`,
      'Retomar com um plano diferente criaria uma mistura dos dois. Rode `planejar` e `aplicar` de ' +
        'novo, e trate a execução antiga como parcial — `minhas_execucoes` mostra o que ela criou.',
    );
  }

  const registro = registroDe(c.db, execucaoId);
  const destino = exigirDestinoPermitido(c.ambiente, linha.destino);
  const nos = enumerarNos(plano, destino.tipo === 'list');

  const antes = c.cliente.requisicoes();
  const reconciliados = await reconciliarIncertos(c, registro, plano, destino, linha.criada_em);
  const requisicoesDeReconciliacao = c.cliente.requisicoes() - antes;

  const jaCriados = nos.filter((n) => registro.idJaCriado(n.nodeId) !== undefined).length;
  const faltando = nos.length - jaCriados;

  const trava = tomarTrava(c.db, c.tokenFp, execucaoId);
  if (!trava.tomada) {
    return {
      execucao_id: execucaoId,
      iniciada: false,
      reconciliados,
      ja_criados: jaCriados,
      faltando,
      requisicoes_de_reconciliacao: requisicoesDeReconciliacao,
      motivo: `há uma execução ativa (#${trava.execucaoId}) com este token. Espere ela terminar.`,
    };
  }

  const cliente = c.cliente;
  const balde = c.balde;
  const trabalho = aplicarPlano({
    cliente,
    plano,
    destino,
    registro,
    ...(balde === undefined ? {} : { fichas: () => balde.fichas() }),
  })
    .catch((erro: unknown) => {
      logger.error({ erro: erro instanceof Error ? erro.message : String(erro) }, 'retomada falhou');
      registro.finalizar('falhou');
    })
    .finally(() => trava.liberar());

  acompanhar(execucaoId, trabalho);
  (c.agendar ?? soltar)(trabalho);

  return {
    execucao_id: execucaoId,
    iniciada: true,
    reconciliados,
    ja_criados: jaCriados,
    faltando,
    requisicoes_de_reconciliacao: requisicoesDeReconciliacao,
  };
}

/**
 * **Uma** leitura da lista resolve todos os `incerto` de uma vez. A chave é
 * `(id da tarefa mãe, nome normalizado)`: sem a mãe, `Copy` de `LP Box` e `Copy`
 * de `LP Combo` seriam a mesma coisa, e a reconciliação marcaria uma como criada
 * sem que ela exista.
 *
 * **E a chave sozinha não basta num destino `list:<id>`** (fase 4c). Até aqui a
 * lista era SEMPRE criada por esta execução, então colisão de nome dentro dela
 * era necessariamente escrita nossa. Numa lista que já existe, a premissa caiu:
 * um `Briefing` de topo que alguém mantém casa `('' | 'briefing')` igual, e
 * reconciliar gravaria o `clickup_id` **da tarefa alheia** no nosso nó — o nosso
 * `Briefing` nunca seria criado e as subtarefas dele nasceriam como filhas da
 * tarefa do estranho. O registro é append-only: essa amarração é permanente.
 *
 * Daí o `criada_em`: numa lista que já existe, só casa tarefa criada **em ou
 * depois** do começo desta execução, porque é quando os nossos `POST` saíram. O
 * preço é a direção da falha, e ela é escolhida: relógio nosso adiantado em
 * relação ao do ClickUp (ou `date_created` ausente) faz a reconciliação **não**
 * casar, e o pior caso vira tarefa duplicada — visível na lista e desfazível à
 * mão. Adoção de tarefa alheia é invisível e permanente.
 */
async function reconciliarIncertos(
  c: Contexto,
  registro: ReturnType<typeof registroDe>,
  plano: Plano,
  destino: Destino,
  criadaEm: string,
): Promise<number> {
  const incertos = new Set(registro.nosIncertos());
  if (incertos.size === 0) return 0;

  // Com destino `list:<id>` (fase 4c) **não há nó de lista no registro**, porque
  // a lista não foi criada por esta execução. Sem este ramo, a reconciliação de
  // uma execução avulsa devolveria `0` em silêncio — e o silêncio aqui custa
  // tarefa duplicada, que é exatamente o que ela existe para evitar.
  const listaId = destino.tipo === 'list' ? destino.id : registro.idJaCriado(NO_DA_LISTA);
  if (listaId === undefined || !c.cliente) return 0;

  interface TarefaExistente {
    id?: unknown;
    name?: unknown;
    parent?: unknown;
    /** Milissegundos, como string — é o que a API do ClickUp devolve. */
    date_created?: unknown;
  }
  const existentes = await c.cliente.todasAsPaginas<TarefaExistente>('/list/' + listaId + '/task', 'tasks', {
    subtasks: true,
    include_closed: true,
  });

  // `undefined` na lista criada por nós: lá toda tarefa é nossa, e exigir data
  // só acrescentaria a chance de duplicar por relógio torto.
  const desde = destino.tipo === 'list' ? Date.parse(criadaEm) : undefined;

  const porChave = new Map<string, string>();
  for (const t of existentes) {
    const id = t.id === undefined || t.id === null ? '' : String(t.id);
    if (!id) continue;
    if (desde !== undefined) {
      const criada = Number(t.date_created);
      if (!Number.isFinite(criada) || criada < desde) continue;
    }
    porChave.set(
      chave(t.parent === undefined || t.parent === null ? undefined : String(t.parent), String(t.name ?? '')),
      id,
    );
  }

  let reconciliados = 0;
  // Nível a nível, porque a chave de um nó depende do id da mãe. E o `node_id`
  // vem do `core/plano/node_id.ts`, nunca de uma fórmula escrita aqui: se os dois
  // divergirem, a reconciliação marca como criado um nó que o `aplicar` não
  // reconhece — e o sintoma é tarefa que o registro jura existir e não existe.
  const andar = (
    tarefas: readonly Plano['tasks'][number][],
    caminho: number[],
    paiId: string | undefined,
  ): void => {
    tarefas.forEach((tarefa, i) => {
      const no = noDaTarefa([...caminho, i]);
      let id = registro.idJaCriado(no);

      if (id === undefined && incertos.has(no)) {
        const achado = porChave.get(chave(paiId, String(tarefa.corpo['name'])));
        if (achado !== undefined) {
          // Existia do outro lado: registra como criada para o aplicar pular.
          registro.item({
            nodeId: no,
            verbo: 'POST',
            caminho: `/list/${listaId}/task`,
            corpoResumo: `reconciliado: ${String(tarefa.corpo['name'])}`,
            estado: 'ok',
            clickupId: achado,
          });
          reconciliados += 1;
          id = achado;
        }
      }

      andar(tarefa.subtasks, [...caminho, i], id);
    });
  };
  andar(plano.tasks, [], undefined);

  return reconciliados;
}

const chave = (paiId: string | undefined, nome: string) => `${paiId ?? ''}|${nome.trim().toLowerCase()}`;

export function textoDeRetomar(s: SaidaDeRetomar): string {
  if (!s.iniciada) return `Não retomada: ${s.motivo}`;
  const linhas = [
    `Execução #${s.execucao_id} retomada em segundo plano.`,
    `${s.ja_criados} nó(s) já criados, ${s.faltando} faltando.`,
  ];
  if (s.reconciliados > 0) {
    linhas.push(
      `${s.reconciliados} escrita(s) incerta(s) foram reconciliadas: existiam no ClickUp e NÃO serão ` +
        `recriadas (${s.requisicoes_de_reconciliacao} requisição de leitura).`,
    );
  }
  linhas.push('', `Acompanhe com \`status_execucao\` (execucao_id: ${s.execucao_id}).`);
  return linhas.join('\n');
}

export const SAIDA_MINHAS = z.object({
  execucoes: z.array(
    z.object({
      execucao_id: z.number(),
      status: z.string(),
      template: z.string(),
      selo: z.string(),
      destino: z.string(),
      requisicoes: z.number(),
      criada_em: z.string(),
      lista_criada: z.string().optional(),
    }),
  ),
});

export type SaidaDeMinhas = z.infer<typeof SAIDA_MINHAS>;

/** O histórico: é por aqui que se acha o `execucao_id` de uma retomada. */
export function minhasExecucoes(c: Contexto, limite = 20): SaidaDeMinhas {
  const linhas = c.db
    .prepare(
      `SELECT e.id, e.status, e.template, e.selo, e.destino, e.requisicoes, e.criada_em,
              (SELECT clickup_id FROM execucao_itens i
                WHERE i.execucao_id = e.id AND i.node_id = 'list' AND i.estado = 'ok') AS lista
         FROM execucoes e ORDER BY e.id DESC LIMIT ?`,
    )
    .all(limite) as unknown as {
    id: number;
    status: string;
    template: string;
    selo: string;
    destino: string;
    requisicoes: number;
    criada_em: string;
    lista: string | null;
  }[];

  return {
    execucoes: linhas.map((l) => ({
      execucao_id: l.id,
      status: l.status,
      template: l.template,
      selo: l.selo,
      destino: l.destino,
      requisicoes: l.requisicoes,
      criada_em: l.criada_em,
      ...(l.lista === null ? {} : { lista_criada: l.lista }),
    })),
  };
}

export function textoDeMinhas(s: SaidaDeMinhas): string {
  if (s.execucoes.length === 0) return 'Nenhuma execução no registro ainda.';
  const linhas = [`${s.execucoes.length} execução(ões), da mais recente:`];
  for (const e of s.execucoes) {
    linhas.push(
      `  #${String(e.execucao_id).padEnd(4)} ${e.status.padEnd(10)} ${e.template.padEnd(17)} ` +
        `${e.selo.padEnd(12)} ${e.requisicoes} req · ${e.criada_em.slice(0, 16).replace('T', ' ')}` +
        `${e.lista_criada === undefined ? '' : ` · lista ${e.lista_criada}`}`,
    );
  }
  linhas.push('', 'Execução `parcial` ou `falhou` pode ser retomada com `retomar_execucao`.');
  return linhas.join('\n');
}
