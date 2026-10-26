/**
 * Tarefa 2.4: as cinco camadas de precedência do §5.2, **com a origem de cada
 * valor**.
 *
 * A origem não é enfeite. O modo de falha de precedência não é o erro — é o
 * **valor plausível vindo da camada errada**, e ele só é pego se estiver escrito
 * na revisão. Daí a saída ser `{canal: {valor: '@logos', origem: 'selo:logos'}}` e
 * não só o valor.
 *
 * Da mais forte para a mais fraca:
 *
 * ```
 * 1. argumento da chamada     planejar(vars: {canal: '@logos'})
 * 2. por_selo do template     por_selo: {logos: {canal: '@logos'}}
 * 3. vars do selo             selos.yaml -> logos.vars.canal
 * 4. default do template      vars: {canal: {default: '@barca'}}
 * 5. required e nada acima -> ERRO (nunca string vazia)
 * ```
 */
import { ErroDeValidacao, ErroEsperado } from '../erros.ts';
import { normalizar } from '../selos/nomes.ts';
import type { ArquivoDeSelos } from '../selos/schema.ts';
import { deIso, hoje, paraIso } from './datas.ts';
import type { Template } from './parse.ts';
import { nomesDeVariaveis } from './placeholders.ts';
import { DE_REPETICAO, EMBUTIDAS } from './plano.ts';

export type Origem = 'argumento' | 'template:por_selo' | `selo:${string}` | 'template:default';

export interface ValorComOrigem {
  readonly valor: string;
  readonly origem: Origem;
}

export interface Resolucao {
  readonly valores: Readonly<Record<string, ValorComOrigem>>;
  /** O selo da chamada, quando o template tem um. */
  readonly selo: { readonly slug: string; readonly nome: string } | undefined;
}

export type Argumentos = Readonly<Record<string, string | number | boolean>>;

/**
 * Quais variáveis este template precisa de fora: as usadas em `{{...}}` mais as
 * declaradas em `vars:`, menos as embutidas e as de repetição.
 */
export function variaveisNecessarias(template: Template): readonly string[] {
  const internas = new Set<string>([...EMBUTIDAS, ...DE_REPETICAO]);
  const usadas = nomesDeVariaveis(template as never).filter((n) => !internas.has(n));
  const declaradas = Object.keys(template.vars ?? {}).filter((n) => !internas.has(n));
  return [...new Set([...usadas, ...declaradas])];
}

/** O nome da variável que carrega o selo: `selo`, ou a declarada com `type: selo`. */
function nomeDaVariavelDeSelo(template: Template): string | undefined {
  for (const [nome, espec] of Object.entries(template.vars ?? {})) {
    if (espec.type === 'selo') return nome;
  }
  return variaveisNecessarias(template).includes('selo') ? 'selo' : undefined;
}

export function resolverVariaveis(opcoes: {
  readonly template: Template;
  readonly argumentos: Argumentos;
  readonly selos: ArquivoDeSelos;
}): Resolucao {
  const { template, argumentos, selos } = opcoes;
  const necessarias = variaveisNecessarias(template);
  const valores: Record<string, ValorComOrigem> = {};
  const faltando: string[] = [];

  // O selo vem primeiro: as camadas 2 e 3 dependem de saber qual é.
  const nomeDoSelo = nomeDaVariavelDeSelo(template);
  const selo = nomeDoSelo === undefined ? undefined : resolverSelo(template, argumentos, selos, nomeDoSelo);

  if (selo !== undefined && nomeDoSelo !== undefined) {
    // O valor de `{{selo}}` é o **nome** do cadastro, não o que foi digitado:
    // `planejar(selo: 'logos')` e `planejar(selo: 'Logos')` têm de produzir a
    // mesma lista "Box do Mês - Logos". O slug fica à parte, para quem precisa.
    valores[nomeDoSelo] = { valor: selo.nome, origem: 'argumento' };
  }

  const doPorSelo = selo ? acharPorSelo(template, selo.slug) : undefined;
  const doSelo = selo ? selos[selo.slug]?.vars : undefined;

  for (const nome of necessarias) {
    if (nome === nomeDoSelo) continue;
    const espec = template.vars?.[nome];

    const candidato =
      achar(argumentos[nome], 'argumento') ??
      achar(doPorSelo?.[nome], 'template:por_selo') ??
      (selo ? achar(doSelo?.[nome], `selo:${selo.slug}`) : undefined) ??
      achar(espec?.default, 'template:default');

    if (candidato === undefined) {
      faltando.push(
        espec?.from_selo
          ? `'${nome}': declarada com from_selo, e o selo ${selo ? `'${selo.slug}'` : 'informado'} não a define`
          : `'${nome}': sem valor em nenhuma camada` + (espec?.required ? ' (required: true)' : ''),
      );
      continue;
    }

    valores[nome] = validarTipo(nome, candidato, espec?.type, selos);
  }

  if (faltando.length > 0) {
    throw new ErroDeValidacao(
      'faltam variáveis para montar o plano:',
      faltando,
      'A ordem de precedência é: argumento da chamada, por_selo do template, vars do selo, ' +
        'default do template. `ler_template` lista as variáveis de cada um.',
    );
  }

  return { valores, selo };
}

function achar(bruto: unknown, origem: Origem): ValorComOrigem | undefined {
  if (bruto === undefined || bruto === null || bruto === '') return undefined;
  return { valor: String(bruto), origem };
}

/** `por_selo` é achado sem diferenciar acento e maiúscula, como o selo. */
function acharPorSelo(template: Template, slug: string): Readonly<Record<string, unknown>> | undefined {
  const alvo = normalizar(slug);
  for (const [chave, valores] of Object.entries(template.por_selo ?? {})) {
    if (normalizar(chave) === alvo) return valores;
  }
  return undefined;
}

function resolverSelo(
  template: Template,
  argumentos: Argumentos,
  selos: ArquivoDeSelos,
  nome: string,
): { slug: string; nome: string } {
  const pedido = argumentos[nome] ?? template.vars?.[nome]?.default;
  if (pedido === undefined || pedido === '') {
    throw new ErroEsperado(
      `este template precisa da variável '${nome}', que é o selo.`,
      `Os selos cadastrados são: ${Object.keys(selos).join(', ')}.`,
    );
  }

  const achado = acharSelo(selos, String(pedido));
  if (achado === undefined) {
    throw new ErroEsperado(
      `'${String(pedido)}' não é um selo cadastrado.`,
      `Os selos são: ${Object.keys(selos).join(', ')}. (Também vale o nome: ` +
        `${Object.values(selos)
          .map((s) => s.nome)
          .join(', ')}.)`,
    );
  }

  // `selos:` no template limita quais ele aceita (§5.2).
  const permitidos = template.selos;
  if (
    Array.isArray(permitidos) &&
    !permitidos.some(
      (p) => normalizar(p) === normalizar(achado.slug) || normalizar(p) === normalizar(achado.nome),
    )
  ) {
    throw new ErroEsperado(
      `o template não aceita o selo '${achado.slug}'.`,
      `Ele declara: ${permitidos.join(', ')}.`,
    );
  }

  return achado;
}

/** Acha por slug **ou** por nome, sem diferenciar acento e maiúscula. */
function acharSelo(selos: ArquivoDeSelos, pedido: string): { slug: string; nome: string } | undefined {
  const alvo = normalizar(pedido);
  for (const [slug, selo] of Object.entries(selos)) {
    if (normalizar(slug) === alvo || normalizar(selo.nome) === alvo) return { slug, nome: selo.nome };
  }
  return undefined;
}

function validarTipo(
  nome: string,
  v: ValorComOrigem,
  tipo: 'selo' | 'date' | 'string' | undefined,
  selos: ArquivoDeSelos,
): ValorComOrigem {
  if (tipo === 'date') {
    // `today` como default é o §5.2: vira a data de hoje, não a string "today".
    if (v.valor === 'today') return { valor: paraIso(hoje()), origem: v.origem };
    deIso(v.valor); // lança a frase que diz o formato
    return v;
  }
  if (tipo === 'selo') {
    const achado = acharSelo(selos, v.valor);
    if (achado === undefined) {
      throw new ErroEsperado(
        `a variável '${nome}' é do tipo selo, e '${v.valor}' não é um selo cadastrado.`,
        `Os selos são: ${Object.keys(selos).join(', ')}.`,
      );
    }
    return { valor: achado.nome, origem: v.origem };
  }
  return v;
}
