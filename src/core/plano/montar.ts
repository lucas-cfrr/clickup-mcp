/**
 * Template + selo + variáveis + data base → o plano, **por um caminho só**.
 *
 * Isto era duas funções: `planejar` (em `mcp/tools/templates.ts`) e `montarPlano`
 * (em `mcp/tools/aplicar.ts`), com a mesma sequência escrita duas vezes. O modo
 * de falha não era cosmético: o `plan_hash` amarra o que foi revisado ao que vai
 * ser criado (§4.2), e ele é calculado sobre o plano que **cada uma** montava.
 * Qualquer divergência entre as duas faria todo `aplicar` recusar com "o
 * plan_hash não corresponde" — uma frase que acusa o template, a grade ou o
 * token, e nunca a causa real.
 *
 * Então a montagem mora aqui, no núcleo: é a MESMA função que o `planejar`, o
 * `aplicar`, a retomada e a contagem de previstas chamam.
 */
import type { Ambiente } from '../ambiente.ts';
import { lerSelos } from '../selos/arquivo.ts';
import { lerTemplate } from '../template/arquivo.ts';
import { type Dia, deIso, hoje } from '../template/datas.ts';
import { buildPlan, type Plano } from '../template/plano.ts';
import type { Template } from '../template/parse.ts';
import { shaDaEspec, TEMPLATE_AVULSO } from './avulso.ts';
import { resolverVariaveis, type ValorComOrigem } from '../template/vars.ts';

interface Comuns {
  /** Onde o cadastro e os templates moram, resolvido na borda (▲1). */
  readonly ambiente: Ambiente;
  readonly selo?: string | undefined;
  readonly vars?: Readonly<Record<string, string | number | boolean>> | undefined;
  /** `AAAA-MM-DD`. Ausente = hoje. */
  readonly start?: string | undefined;
  /**
   * `AAAA-MM-DD`: o dia que `{{today}}` renderiza. Ausente = o relógio.
   *
   * É o par do `start`, e pela mesma razão: quem **escreve** grava na procedência
   * o dia que usou e o devolve na retomada, para o plano remontar igual amanhã.
   * Ver o `hoje` do `buildPlan`.
   */
  readonly hoje?: string | undefined;
}

/**
 * **Duas entradas, uma sequência.** Ou o slug de um template de `templates/`, ou
 * uma `espec` montada em memória (a fase 4c, pela `plano/avulso.ts`). O que muda
 * é **só a primeira linha** do corpo — de onde o template vem —, e é por isso
 * que a segunda porta não é uma segunda máquina: o `plan_hash` continua saindo
 * do mesmo cálculo sobre o mesmo plano, que é a defesa do cabeçalho acima.
 */
export type ArgumentosDoPlano = Comuns &
  (
    | { readonly template: string; readonly espec?: undefined }
    | { readonly espec: Template; readonly template?: undefined }
  );

export interface PlanoMontado {
  readonly plano: Plano;
  /** O slug do template como está no arquivo. */
  readonly slug: string;
  /** `sha256` do texto do YAML — é o que a procedência grava. */
  readonly sha: string;
  /** O slug do selo resolvido, quando o template tem um. */
  readonly selo: string | undefined;
  readonly start: Dia;
  /** O dia que `{{today}}` renderizou — é o que a procedência grava. */
  readonly hoje: Dia;
  /** Valor **e origem** de cada variável (§5.2). */
  readonly variaveis: Readonly<Record<string, ValorComOrigem>>;
}

export function montarPlano(args: ArgumentosDoPlano): PlanoMontado {
  const t =
    args.espec === undefined
      ? lerTemplate(args.ambiente, args.template)
      : { template: args.espec, slug: TEMPLATE_AVULSO, sha: shaDaEspec(args.espec) };
  const selos = lerSelos(args.ambiente);
  const argumentos = { ...args.vars, ...(args.selo === undefined ? {} : { selo: args.selo }) };
  const resolucao = resolverVariaveis({ template: t.template, argumentos, selos });
  const start = args.start === undefined ? hoje() : deIso(args.start);
  const diaDeHoje = args.hoje === undefined ? hoje() : deIso(args.hoje);
  const grade = resolucao.selo ? selos[resolucao.selo.slug]?.grade : undefined;

  const plano = buildPlan({
    template: t.template,
    variaveis: Object.fromEntries(Object.entries(resolucao.valores).map(([k, v]) => [k, v.valor])),
    start,
    hoje: diaDeHoje,
    ...(resolucao.selo && grade ? { fonte: { selo: resolucao.selo.slug, grade } } : {}),
  });

  return {
    plano,
    slug: t.slug,
    sha: t.sha,
    selo: resolucao.selo?.slug,
    start,
    hoje: diaDeHoje,
    variaveis: resolucao.valores,
  };
}
