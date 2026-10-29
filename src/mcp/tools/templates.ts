import { z } from 'zod';
import { custoDoPlano } from '../../core/plano/custo.ts';
import type { Ambiente } from '../../core/ambiente.ts';
import { type Destino, exigirDestinoPermitido, parsearDestino } from '../../core/plano/destino.ts';
import { destinoPadrao } from '../../core/selos/destinos.ts';
import { planHash } from '../../core/plano/hash.ts';
import { montarPlano } from '../../core/plano/montar.ts';
import { lerTemplate, lerTodosOsTemplates, slugsDeTemplates } from '../../core/template/arquivo.ts';
import { hoje, paraIso } from '../../core/template/datas.ts';
import { buildPlan, type TarefaDoPlano } from '../../core/template/plano.ts';
import { variaveisNecessarias } from '../../core/template/vars.ts';
import { ehErroEsperado } from '../../core/erros.ts';

export const SAIDA_LISTAR = z.object({
  templates: z.array(
    z.object({
      template: z.string(),
      lista: z.string(),
      tarefas: z.number(),
      variaveis: z.array(z.string()),
      por_selo: z.boolean(),
      sha: z.string(),
    }),
  ),
});

export const SAIDA_LER = z.object({
  template: z.string(),
  sha: z.string(),
  lista: z.string(),
  variaveis: z.array(z.string()),
  por_selo: z.boolean(),
  texto: z.string(),
});

export const SAIDA_VALIDAR = z.object({
  validos: z.array(z.object({ template: z.string(), variaveis: z.array(z.string()) })),
  invalidos: z.array(z.object({ template: z.string(), problema: z.string() })),
});

const VARIAVEL = z.object({ valor: z.string(), origem: z.string() });

const CUSTO = z.object({
  requisicoes: z.number(),
  estimativa: z.string(),
  /**
   * O irmão legível por máquina do `estimativa`, que é `1m31s` — e por isso ele
   * **tem** de estar aqui: `z.object` vira `additionalProperties: false` no
   * `outputSchema` declarado, então campo que o código põe e o schema não
   * declara faz o host **descartar a resposta inteira**. Sem `segundos`, a barra
   * de progresso da fase 4 teria de parsear `1m31s`.
   */
  segundos: z.number(),
  teto_por_minuto: z.number(),
  observacao: z.string(),
  detalhe: z.object({
    lista: z.number(),
    statuses: z.number(),
    conferencia_de_campos: z.number(),
    campos: z.number(),
    tarefas: z.number(),
    checklists: z.number(),
    itens_de_checklist: z.number(),
  }),
});

/**
 * Um nó da árvore do plano — **achatado**, com `profundidade` em vez de
 * `subtasks`.
 *
 * Por que achatado e não recursivo: `z.lazy` gera `$ref`/`$defs` no
 * `outputSchema` publicado, e aí duas coisas que este repo depende param de
 * valer — o `additionalProperties: false` deixa de ser legível de fora (é o
 * defeito do `custo.segundos`, §tests/contrato-de-saida) e a guarda que atravessa
 * a fronteira do protocolo teria de resolver referência para conferir campo. A
 * árvore do plano é para ler, não para andar: `profundidade` é o recuo, e é tudo
 * o que a tela e o texto usam.
 */
const NO_DO_PLANO = z.object({
  nome: z.string(),
  /** 0 é tarefa de topo. A ordem do array é a de criação, nível a nível (3b.1). */
  profundidade: z.number(),
  /** AAAA-MM-DD, não `dd/mm`: num template que atravessa o ano, `03/01` não diz qual. */
  start_date: z.string().optional(),
  due_date: z.string().optional(),
  /**
   * As linhas da grade que casaram **com esta tarefa** — e não a contagem por
   * linha do `linhas_que_casaram`, que é o agregado. É aqui que a armadilha do
   * "contém" fica visível: `Copy` casando com `Copy Combo` aparece como uma
   * linha a mais nesta tarefa, com as pessoas dela.
   */
  linhas: z.array(z.string()).optional(),
  pessoas: z.array(z.string()).optional(),
  checklists: z.number().optional(),
  itens_de_checklist: z.number().optional(),
});

export const SAIDA_PLANEJAR = z.object({
  custo: CUSTO,
  plan_hash: z.string(),
  destino: z.string().optional(),
  /**
   * De onde o `destino` veio: `argumento`, `destinos de '<selo>'` ou
   * `space_padrao de '<selo>'`. Padrão que não diz de onde veio é padrão que
   * ninguém consegue conferir — e é o campo que a dash usa para dizer, ao lado
   * do botão de aplicar, que o lugar não foi digitado nesta chamada.
   */
  destino_origem: z.string().optional(),
  template: z.string(),
  sha: z.string(),
  selo: z.string().optional(),
  lista: z.string(),
  start: z.string(),
  variaveis: z.record(z.string(), VARIAVEL),
  total_de_tarefas: z.number(),
  tarefas_mae: z.number(),
  subtarefas: z.number(),
  checklists: z.number(),
  itens_de_checklist: z.number(),
  campos: z.number(),
  statuses: z.number(),
  primeira_data: z.string().optional(),
  ultima_data: z.string().optional(),
  linhas_que_casaram: z.record(z.string(), z.number()),
  mostrando: z.number(),
  tarefas: z.array(NO_DO_PLANO),
  avisos: z.array(z.string()),
});

export type SaidaDeListar = z.infer<typeof SAIDA_LISTAR>;
export type SaidaDeLer = z.infer<typeof SAIDA_LER>;
export type SaidaDeValidar = z.infer<typeof SAIDA_VALIDAR>;
export type SaidaDePlanejar = z.infer<typeof SAIDA_PLANEJAR>;

export function listarTemplates(ambiente: Ambiente): SaidaDeListar {
  return {
    templates: lerTodosOsTemplates(ambiente).map((t) => ({
      template: t.slug,
      lista: t.template.list.name,
      tarefas: (t.template.tasks ?? []).length,
      variaveis: [...variaveisNecessarias(t.template)],
      por_selo: t.template.assign_by_selo === true || t.template.assign_by_team !== undefined,
      sha: t.sha.slice(0, 12),
    })),
  };
}

export function textoDeListarTemplates(s: SaidaDeListar): string {
  const linhas = [`${s.templates.length} template(s):`];
  for (const t of s.templates) {
    linhas.push(
      `  ${t.template.padEnd(17)} lista "${t.lista}" · ${t.tarefas} tarefa(s) no topo · ` +
        `vars: ${t.variaveis.join(', ') || '(nenhuma)'}${t.por_selo ? ' · atribui por selo' : ''}`,
    );
  }
  return linhas.join('\n');
}

export function lerTemplateCompleto(ambiente: Ambiente, ref: string): SaidaDeLer {
  const t = lerTemplate(ambiente, ref);
  return {
    template: t.slug,
    sha: t.sha,
    lista: t.template.list.name,
    variaveis: [...variaveisNecessarias(t.template)],
    por_selo: t.template.assign_by_selo === true || t.template.assign_by_team !== undefined,
    texto: t.texto,
  };
}

export function textoDeLerTemplate(s: SaidaDeLer): string {
  return [
    `${s.template} — lista "${s.lista}" (sha ${s.sha.slice(0, 12)})`,
    `Variáveis a informar: ${s.variaveis.join(', ') || '(nenhuma)'}`,
    s.por_selo ? 'Atribui responsáveis a partir da grade do selo.' : 'Não atribui responsáveis.',
    '',
    s.texto.trimEnd(),
  ].join('\n');
}

/**
 * A mesma validação que o CI roda (`check:templates`): monta o plano com
 * `"exemplo"` em cada variável, **menos `dia` e `n`** — é o que faz uso de
 * `{{dia}}` fora de uma repetição continuar dando erro.
 */
export function validarTemplate(ambiente: Ambiente, ref?: string): SaidaDeValidar {
  const slugs = ref ? [lerTemplate(ambiente, ref).slug] : [...slugsDeTemplates(ambiente)];
  const validos: SaidaDeValidar['validos'] = [];
  const invalidos: SaidaDeValidar['invalidos'] = [];

  for (const slug of slugs) {
    try {
      const t = lerTemplate(ambiente, slug);
      const variaveis = variaveisNecessarias(t.template);
      buildPlan({
        template: t.template,
        variaveis: Object.fromEntries(variaveis.map((v) => [v, 'exemplo'])),
        start: hoje(),
        fonte: { selo: 'exemplo', grade: {} },
      });
      validos.push({ template: slug, variaveis: [...variaveis] });
    } catch (erro) {
      invalidos.push({ template: slug, problema: ehErroEsperado(erro) ? erro.frase : String(erro) });
    }
  }
  return { validos, invalidos };
}

export function textoDeValidar(s: SaidaDeValidar): string {
  const linhas: string[] = [];
  if (s.invalidos.length === 0) {
    linhas.push(`${s.validos.length} template(s) válido(s).`);
  } else {
    linhas.push(`${s.invalidos.length} template(s) INVÁLIDO(s):`);
    for (const i of s.invalidos) linhas.push(`  ${i.template}: ${i.problema}`);
    linhas.push('');
  }
  for (const v of s.validos) {
    linhas.push(`  ${v.template.padEnd(17)} ok · vars: ${v.variaveis.join(', ') || '(nenhuma)'}`);
  }
  return linhas.join('\n');
}

/** Quantas tarefas em qualquer nível, e quantos checklists e itens. */
function contar(tarefas: readonly TarefaDoPlano[]): {
  total: number;
  subtarefas: number;
  checklists: number;
  itens: number;
  datas: number[];
} {
  let total = 0;
  let subtarefas = 0;
  let checklists = 0;
  let itens = 0;
  const datas: number[] = [];
  const andar = (lista: readonly TarefaDoPlano[], profundidade: number): void => {
    for (const t of lista) {
      total += 1;
      if (profundidade > 0) subtarefas += 1;
      checklists += t.checklists.length;
      for (const c of t.checklists) {
        itens += ((c as { items?: unknown[] }).items ?? []).length;
      }
      for (const chave of ['due_date', 'start_date'] as const) {
        const v = t.corpo[chave];
        if (typeof v === 'number') datas.push(v);
      }
      andar(t.subtasks, profundidade + 1);
    }
  };
  andar(tarefas, 0);
  return { total, subtarefas, checklists, itens, datas };
}

/**
 * A árvore do plano, com **qual linha do selo casou** por tarefa. É a mitigação
 * da armadilha do "contém" (§4.3) e a parte que mais muda o dia de quem revisa:
 * casamento indesejado passa a ser visível aqui, em vez de aparecer na
 * notificação de alguém.
 *
 * Ela é **uma só**: o texto (§3.4) e a dash da 4.2 leem a mesma lista, o texto
 * por `linhasDaArvore` e a dash pelo `structuredContent`. Eram duas — uma árvore
 * de strings para o texto e nada para a tela — e duas fontes para a mesma
 * informação é como a tela passa a mostrar um casamento que o texto não mostra.
 */
function arvoreDoPlano(tarefas: readonly TarefaDoPlano[], limite: number): z.infer<typeof NO_DO_PLANO>[] {
  const nos: z.infer<typeof NO_DO_PLANO>[] = [];
  const andar = (lista: readonly TarefaDoPlano[], profundidade: number): void => {
    for (const t of lista) {
      const start = t.corpo['start_date'];
      const due = t.corpo['due_date'];
      const itens = t.checklists.reduce<number>(
        (soma, c) => soma + ((c as { items?: unknown[] }).items ?? []).length,
        0,
      );
      nos.push({
        nome: String(t.corpo['name']),
        profundidade,
        ...(typeof start === 'number' ? { start_date: paraIso(doMs(start)) } : {}),
        ...(typeof due === 'number' ? { due_date: paraIso(doMs(due)) } : {}),
        ...(t.atribuicao === undefined
          ? {}
          : { linhas: [...t.atribuicao.linhas], pessoas: t.atribuicao.pessoas.map((p) => p.nome) }),
        ...(t.checklists.length === 0 ? {} : { checklists: t.checklists.length, itens_de_checklist: itens }),
      });
      andar(t.subtasks, profundidade + 1);
    }
  };
  andar(tarefas.slice(0, limite), 0);
  return nos;
}

/**
 * As linhas de texto da árvore — exportada porque é o `comoTexto` que as lê, e o
 * texto é o contrato para quem **não** tem app (§3.4).
 *
 * O dia sai como `dd/mm` aqui e como ISO no estruturado, de propósito: no texto
 * o ano é redundante (a linha do `start` já está acima), e na tela o `dd/mm` de
 * uma tarefa de janeiro num plano de novembro seria ambíguo.
 */
export function linhasDaArvore(nos: readonly z.infer<typeof NO_DO_PLANO>[]): string[] {
  return nos.map((no) => {
    const datas: string[] = [];
    if (no.start_date !== undefined) datas.push(`começa ${ddmm(no.start_date)}`);
    if (no.due_date !== undefined) datas.push(`vence ${ddmm(no.due_date)}`);
    const linhas = no.linhas ?? [];
    const quem =
      linhas.length > 0
        ? ` · linha ${linhas.join('+')} → ${(no.pessoas ?? []).join(', ') || '(ninguém)'}`
        : '';
    const recuo = '  '.repeat(no.profundidade + 1);
    return `${recuo}${no.nome}${datas.length > 0 ? ` — ${datas.join(', ')}` : ''}${quem}`;
  });
}

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function planejar(opcoes: {
  readonly ambiente: Ambiente;
  readonly template: string;
  readonly selo?: string | undefined;
  readonly vars?: Readonly<Record<string, string | number | boolean>> | undefined;
  readonly start?: string | undefined;
  readonly limite?: number | undefined;
  /** `space:<id>` ou `folder:<id>`. Conferido contra a allowlist (§7.2). */
  readonly destino?: string | undefined;
  /**
   * A impressão digital do token, que entra no `plan_hash` (3a.5). Sem token, o
   * hash é de um plano que **nenhum** `aplicar` vai aceitar — e isso é o certo:
   * planejar funciona sem token, aplicar não.
   */
  readonly tokenFp?: string | undefined;
}): SaidaDePlanejar {
  // A MESMA função que o `aplicar` e a retomada chamam: é o que garante que o
  // `plan_hash` revisado aqui é o plano que vai ser criado lá (§4.2).
  const { plano, slug, sha, selo, start, variaveis } = montarPlano({
    ambiente: opcoes.ambiente,
    template: opcoes.template,
    ...(opcoes.selo === undefined ? {} : { selo: opcoes.selo }),
    ...(opcoes.vars === undefined ? {} : { vars: opcoes.vars }),
    ...(opcoes.start === undefined ? {} : { start: opcoes.start }),
  });

  const c = contar(plano.tasks);
  const linhasQueCasaram: Record<string, number> = {};
  const somar = (lista: readonly TarefaDoPlano[]): void => {
    for (const t2 of lista) {
      for (const linha of t2.atribuicao?.linhas ?? []) {
        linhasQueCasaram[linha] = (linhasQueCasaram[linha] ?? 0) + 1;
      }
      somar(t2.subtasks);
    }
  };
  somar(plano.tasks);

  const limite = opcoes.limite ?? 15;
  const ordenadas = [...c.datas].sort((a, b) => a - b);
  const tokenFp = opcoes.tokenFp ?? 'sem-token';

  const avisos = [...plano.avisos];

  // O destino é **resolvido** aqui, na ordem argumento → cadastro. O argumento
  // ganha de propósito: tirar isso de quem chama impediria aplicar num folder
  // avulso sem antes editar o YAML.
  const padrao = selo === undefined ? undefined : destinoPadrao(opcoes.ambiente, selo, slug);
  const bruto = opcoes.destino ?? padrao?.bruto;
  const origem = opcoes.destino === undefined ? padrao?.origem : 'argumento';

  // E a allowlist é conferida **só para o destino digitado**. A assimetria é a
  // decisão, e o motivo é que `planejar` não escreve nada:
  //
  // - **digitado** → RECUSA, como desde a 3a.5: descobrir que o space não é
  //   permitido depois de revisar 124 tarefas é descobrir tarde;
  // - **vindo do cadastro** → AVISO. Recusar aqui quebrava planejar inteiro para
  //   quem não configurou `CLICKUP_WRITE_SCOPE` — que é o padrão documentado, só
  //   o space de testes. O produto passaria a não conseguir **ler** um plano do
  //   `logos` numa máquina sem escopo de produção, por causa de um padrão que
  //   ninguém pediu naquela chamada. Quem recusa de verdade é o `aplicar`, no
  //   momento em que a escrita ia acontecer — e o aviso faz isso aparecer agora,
  //   que era o ponto da 3a.5.
  let destino: Destino | undefined;
  if (bruto !== undefined && opcoes.destino !== undefined) {
    destino = exigirDestinoPermitido(opcoes.ambiente, bruto);
  } else if (bruto !== undefined) {
    const doCadastro = parsearDestino(bruto);
    destino = doCadastro;
    const permitidos = opcoes.ambiente.escopoDeEscrita;
    if (!permitidos.some((x) => x.tipo === doCadastro.tipo && x.id === doCadastro.id)) {
      // Curto de propósito: ele entra no texto E no `avisos` do estruturado, e
      // numa chamada sem `CLICKUP_WRITE_SCOPE` configurado ele sai em TODO
      // planejar de selo de produção — o orçamento de resposta do §3a.6 é real.
      avisos.push(
        `o destino padrão ${bruto} está fora da allowlist deste processo, então \`aplicar\` vai ` +
          'recusar. Ajuste CLICKUP_WRITE_SCOPE no host, ou passe um `destino` permitido.',
      );
    }
  }

  // Conflito entre o que foi digitado e o que o cadastro diz: usa o digitado e
  // **avisa**. Recusar impediria o folder avulso; ficar calado é como um id
  // colado do selo errado passa sem ninguém ver.
  if (opcoes.destino !== undefined && padrao !== undefined && padrao.bruto !== opcoes.destino.trim()) {
    avisos.push(
      `o destino informado difere do padrão de '${slug}' em '${selo}' (${padrao.bruto}, de ` +
        `${padrao.origem}). O informado é o que vale.`,
    );
  }

  // Um template aplicado numa lista que já existe **não** põe os status dele
  // (`core/aplicar.ts`, passo 2): sobrescrever os status de uma lista que outra
  // pessoa mantém é mexer no trabalho dela. O plano continua listando os status
  // do template porque eles são o template — então o que não pode faltar é a
  // frase que diz que eles não vão ser aplicados. Calado, o campo `statuses: 7`
  // promete o que a execução não faz.
  if (destino?.tipo === 'list' && plano.statuses && plano.statuses.length > 0) {
    avisos.push(
      `o destino é uma lista que já existe (list:${destino.id}), então os ${plano.statuses.length} ` +
        'status deste template NÃO serão aplicados: eles são atributo da lista, e a lista é de quem ' +
        'a mantém. As tarefas nascem no primeiro status que ela já tem.',
    );
  }

  return {
    // O custo conhece o **destino resolvido**, e não só o plano: com `list:<id>`
    // (fase 4c) a lista não é criada e os status não são tocados, e as duas
    // linhas da conta vão a zero. Sem este argumento, `planejar` imprimia 1 ou 2
    // requisições mais do que `aplicar` gasta — e a estimativa alta é o modo de
    // falha que o ▲6 registra: a barra trava perto do fim.
    custo: custoDoPlano(plano, undefined, destino?.tipo === 'list'),
    plan_hash: planHash(plano, tokenFp),
    ...(destino === undefined ? {} : { destino: `${destino.tipo}:${destino.id}` }),
    ...(origem === undefined ? {} : { destino_origem: origem }),
    template: slug,
    sha: sha.slice(0, 12),
    ...(selo === undefined ? {} : { selo }),
    lista: String(plano.list['name']),
    start: paraIso(start),
    variaveis: Object.fromEntries(
      Object.entries(variaveis).map(([k, v]) => [k, { valor: v.valor, origem: v.origem }]),
    ),
    total_de_tarefas: c.total,
    tarefas_mae: plano.tasks.length,
    subtarefas: c.subtarefas,
    checklists: c.checklists,
    itens_de_checklist: c.itens,
    campos: plano.custom_fields?.length ?? 0,
    statuses: plano.statuses?.length ?? 0,
    ...(ordenadas[0] === undefined ? {} : { primeira_data: paraIso(doMs(ordenadas[0])) }),
    ...(ordenadas.at(-1) === undefined ? {} : { ultima_data: paraIso(doMs(ordenadas.at(-1) as number)) }),
    linhas_que_casaram: linhasQueCasaram,
    mostrando: Math.min(limite, plano.tasks.length),
    tarefas: arvoreDoPlano(plano.tasks, limite),
    avisos,
  };
}

function doMs(ms: number): { ano: number; mes: number; dia: number } {
  const d = new Date(ms);
  return { ano: d.getFullYear(), mes: d.getMonth() + 1, dia: d.getDate() };
}

export function textoDePlanejar(s: SaidaDePlanejar): string {
  const d = s.custo.detalhe;
  const linhas = [
    // O custo é o PRIMEIRO campo do texto (§8.2): é o número com que se decide
    // aplicar um selo agora e os outros quatro depois.
    `Custo: ${s.custo.requisicoes} requisições, ~${s.custo.estimativa} a ${s.custo.teto_por_minuto}/min.`,
    `  ${d.lista} lista + ${d.tarefas} tarefa(s)` +
      `${d.statuses > 0 ? ' + 1 PUT de status' : ''}` +
      `${d.conferencia_de_campos > 0 ? ` + 1 conferência de campos + ${d.campos} campo(s)` : ''}` +
      `${d.checklists > 0 ? ` + ${d.checklists} checklist(s) + ${d.itens_de_checklist} item(ns)` : ''}.`,
    `  ${s.custo.observacao}`,
    '',
    `${s.template}${s.selo ? ` × ${s.selo}` : ''} → lista "${s.lista}" (start ${s.start}, sha ${s.sha})`,
    `${s.total_de_tarefas} tarefas (${s.tarefas_mae} no topo + ${s.subtarefas} subtarefa(s))` +
      `${s.campos > 0 ? `, ${s.campos} campo(s)` : ''}${s.statuses > 0 ? `, ${s.statuses} status` : ''}` +
      `${s.checklists > 0 ? `, ${s.checklists} checklist(s) com ${s.itens_de_checklist} item(ns)` : ''}.`,
  ];
  if (s.primeira_data) linhas.push(`Datas de ${s.primeira_data} a ${s.ultima_data}.`);
  if (s.destino) {
    linhas.push(`Destino conferido: ${s.destino}${s.destino_origem ? ` (${s.destino_origem})` : ''}.`);
  }
  linhas.push(`plan_hash: ${s.plan_hash.slice(0, 16)}… (vale para este token e para este plano)`, '');

  linhas.push('Variáveis:');
  for (const [nome, v] of Object.entries(s.variaveis)) {
    linhas.push(`  ${nome.padEnd(10)} ${v.valor.padEnd(14)} (${v.origem})`);
  }

  if (Object.keys(s.linhas_que_casaram).length > 0) {
    linhas.push(
      '',
      'Linhas do selo que casaram: ' +
        Object.entries(s.linhas_que_casaram)
          .map(([l, n]) => `${l} em ${n} tarefa(s)`)
          .join(', '),
    );
  }

  linhas.push(
    '',
    `Tarefas (mostrando ${s.mostrando} de ${s.tarefas_mae} no topo):`,
    ...linhasDaArvore(s.tarefas),
  );
  if (s.mostrando < s.tarefas_mae) {
    linhas.push(`  … e ${s.tarefas_mae - s.mostrando} outra(s). Use \`limite\` para ver mais.`);
  }
  if (s.avisos.length > 0) linhas.push('', ...s.avisos.map((a) => `aviso: ${a}`));
  return linhas.join('\n');
}
