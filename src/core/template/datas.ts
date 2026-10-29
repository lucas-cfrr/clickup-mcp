/**
 * Tarefa 2.2: as datas, que são **a armadilha número quatro** do CLAUDE.md.
 *
 * `toMs` combina o dia com **meio-dia local** — não é arbitrário: com 00:00 o
 * fuso desloca o dia exibido no ClickUp, e a tarefa aparece um dia antes para
 * quem olha de outro fuso. Consequência direta: os testes **só passam com
 * `TZ=America/Sao_Paulo`**, pinado no `vitest.config.ts` e no CI (▲2).
 *
 * O dia é um registro `{ano, mes, dia}`, e não um `Date`. É o porte fiel do
 * `date` do Python, e corta uma classe inteira de bug: `Date` carrega hora e
 * fuso, e somar dias num `Date` à meia-noite erra em transição de horário de
 * verão. Aqui só `toMs` conhece fuso.
 */
import { ErroEsperado } from '../erros.ts';
import { normalizar } from '../selos/nomes.ts';

export const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

/** Na ordem do `date.weekday()` do Python: **segunda = 0**. */
export const DIAS_SEMANA = ['segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado', 'domingo'] as const;

/** Um dia do calendário, sem hora e sem fuso. `mes` é 1–12. */
export interface Dia {
  readonly ano: number;
  readonly mes: number;
  readonly dia: number;
}

export function ultimoDiaDoMes(ano: number, mes: number): number {
  // Dia 0 do mês seguinte é o último do mês pedido.
  return new Date(ano, mes, 0).getDate();
}

export function deIso(texto: string): Dia {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto.trim());
  if (!m) {
    throw new ErroEsperado(
      `'${texto}' não é uma data no formato AAAA-MM-DD.`,
      'Exemplo: 2026-11-01. O dia é sempre o primeiro do mês nos templates de mês inteiro.',
    );
  }
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mes < 1 || mes > 12 || dia < 1 || dia > ultimoDiaDoMes(ano, mes)) {
    throw new ErroEsperado(`a data '${texto}' não existe no calendário.`);
  }
  return { ano, mes, dia };
}

export function paraIso(d: Dia): string {
  return `${String(d.ano).padStart(4, '0')}-${String(d.mes).padStart(2, '0')}-${String(d.dia).padStart(2, '0')}`;
}

export function hoje(): Dia {
  const agora = new Date();
  return { ano: agora.getFullYear(), mes: agora.getMonth() + 1, dia: agora.getDate() };
}

/**
 * O dia em milissegundos, a **meio-dia local**. É o `_to_ms` do Python, e o único
 * lugar deste arquivo que conhece fuso.
 */
export function toMs(d: Dia): number {
  return new Date(d.ano, d.mes - 1, d.dia, 12, 0, 0, 0).getTime();
}

export function somarDias(d: Dia, dias: number): Dia {
  // Meio-dia como âncora: somar dias a partir de 00:00 pode cair em transição de
  // horário de verão e devolver o dia anterior.
  const base = new Date(d.ano, d.mes - 1, d.dia, 12, 0, 0, 0);
  base.setDate(base.getDate() + dias);
  return { ano: base.getFullYear(), mes: base.getMonth() + 1, dia: base.getDate() };
}

/**
 * Mesmo dia N meses depois ou antes, **limitado ao fim do mês**: 31/03 menos um
 * mês é 28 ou 29/02, nunca 31/02 nem 03/03. Porte do `_add_months`.
 */
export function somarMeses(d: Dia, meses: number): Dia {
  const total = d.mes - 1 + meses;
  const ano = d.ano + Math.floor(total / 12);
  const mes = (((total % 12) + 12) % 12) + 1;
  return { ano, mes, dia: Math.min(d.dia, ultimoDiaDoMes(ano, mes)) };
}

/** **Segunda = 0**, como o Python — e não como o `getDay()`, onde domingo é 0. */
export function diaDaSemana(d: Dia): number {
  return (new Date(d.ano, d.mes - 1, d.dia, 12, 0, 0, 0).getDay() + 6) % 7;
}

/** Todos os dias do mês de `d`, do primeiro ao último. */
export function diasDoMes(d: Dia): readonly Dia[] {
  const total = ultimoDiaDoMes(d.ano, d.mes);
  return Array.from({ length: total }, (_, i) => ({ ano: d.ano, mes: d.mes, dia: i + 1 }));
}

/** `quinta` ou `quinta-feira` → 3. Porte do `_weekday`, com a mesma recusa. */
export function indiceDoDiaDaSemana(nome: unknown): number {
  const procurado = normalizar(String(nome ?? '')).replace(/-feira$/, '');
  const i = DIAS_SEMANA.indexOf(procurado as (typeof DIAS_SEMANA)[number]);
  if (i === -1) {
    throw new ErroEsperado(
      `repeat weekday_of_month exige 'weekday' entre: ${DIAS_SEMANA.join(', ')} (veio ${JSON.stringify(nome)}).`,
    );
  }
  return i;
}

/**
 * Fase 4c: **o hoje de São Paulo**, por `Intl` — e não o `hoje()` acima.
 *
 * São duas funções de propósito. O `hoje()` lê o relógio do processo e é o que
 * preenche `{{today}}`, o `start` implícito e os 21 golden files: mexer nele é
 * mexer na paridade. As expressões de data do avulso (`hoje`, `amanhã`,
 * `nesta quinta`) são **o dia de quem pede**, e quem pede está em São Paulo
 * mesmo quando o processo não está — numa máquina em `TZ=UTC`, às 22h de uma
 * quarta, `amanhã` tem de ser quinta e não sexta.
 */
export function hojeEmSaoPaulo(): Dia {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  // `en-CA` formata como `AAAA-MM-DD`, que é o que o `deIso` já sabe ler.
  return deIso(partes);
}

/** As formas que `lerExpressaoDeData` aceita, na frase da recusa. */
export const FORMAS_DE_DATA = [
  'AAAA-MM-DD (2026-11-14)',
  'dd/mm/aaaa (14/11/2026)',
  'dd/mm (14/11, a próxima ocorrência futura)',
  'hoje',
  'amanhã',
  'em N dias (em 3 dias)',
  'nesta <dia da semana> (nesta quinta)',
  'próxima <dia da semana> (próxima quinta)',
] as const;

/**
 * Uma data dita por quem pede → um `Dia`. Nenhum relógio aqui: `hoje` **entra
 * como argumento**, e é isso que faz cada forma ser testável sem esperar o
 * calendário virar.
 *
 * `AAAA-MM-DD` não estava no pedido original e entra por coerência: o mesmo
 * servidor já exige ISO em `start`, e recusar ISO numa ferramenta ao lado seria
 * armadilha. O que não casa com nenhuma forma é recusa **listando as aceitas** —
 * adivinhar o que `14.11` quis dizer é como se cria tarefa com o vencimento
 * errado sem ninguém ver.
 */
export function lerExpressaoDeData(texto: string, hojeDe: Dia): Dia {
  const bruto = String(texto).trim();
  const limpo = normalizar(bruto);

  if (limpo === 'hoje') return hojeDe;
  if (limpo === 'amanha') return somarDias(hojeDe, 1);

  if (/^\d{4}-\d{2}-\d{2}$/.test(bruto)) return deIso(bruto);

  const emDias = /^em\s+(\d+)\s+dias?$/.exec(limpo);
  if (emDias) return somarDias(hojeDe, Number(emDias[1]));

  const barras = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?$/.exec(bruto);
  if (barras) return deBarras(bruto, barras, hojeDe);

  const semana = /^(nesta|nessa|esta|essa|proxima|proximo)\s+(.+)$/.exec(limpo);
  if (semana) {
    const alvo = indiceDoDiaDaSemanaOuRecusa(bruto, semana[2] as string);
    // "nesta quinta" conta a semana a partir de segunda, e **hoje conta**: pedido
    // numa quinta, `nesta quinta` é hoje. "próxima quinta" é a da semana
    // seguinte. Sem essa distinção, as duas significariam a mesma coisa em três
    // dias da semana e coisas diferentes nos outros quatro.
    const daSemana = somarDias(hojeDe, alvo - diaDaSemana(hojeDe));
    const proxima = (semana[1] as string).startsWith('proxim');
    return proxima ? somarDias(daSemana, 7) : daSemana;
  }

  throw new ErroEsperado(
    `'${bruto}' não é uma data que eu saiba ler.`,
    `As formas aceitas são: ${FORMAS_DE_DATA.join('; ')}.`,
  );
}

/**
 * `dd/mm` **sem ano é a próxima ocorrência futura**, nunca uma data no passado:
 * um `30/01` pedido em novembro quer janeiro do ano que vem, e criar a tarefa
 * vencida é o erro que ninguém revisa. Com ano de dois dígitos, `26` é 2026 —
 * século fixo, porque a alternativa (janela deslizante) muda de significado
 * sozinha com o tempo.
 */
function deBarras(bruto: string, m: RegExpExecArray, hojeDe: Dia): Dia {
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  const anoDito = m[3] === undefined ? undefined : Number(m[3].length === 2 ? `20${m[3]}` : m[3]);

  const existe = (ano: number): boolean =>
    mes >= 1 && mes <= 12 && dia >= 1 && dia <= ultimoDiaDoMes(ano, mes);

  if (anoDito !== undefined) {
    if (!existe(anoDito)) throw new ErroEsperado(`a data '${bruto}' não existe no calendário.`);
    return { ano: anoDito, mes, dia };
  }

  if (mes < 1 || mes > 12) throw new ErroEsperado(`a data '${bruto}' não existe no calendário.`);
  const futuro = mes > hojeDe.mes || (mes === hojeDe.mes && dia >= hojeDe.dia);
  const ano = futuro ? hojeDe.ano : hojeDe.ano + 1;
  if (!existe(ano)) {
    // 29/02 sem ano, num ano não bissexto: o ano seguinte que tenha o dia é o
    // que a pessoa quis, e inventar 28/02 seria decidir por ela.
    for (const tentativa of [ano + 1, ano + 2, ano + 3]) {
      if (existe(tentativa)) return { ano: tentativa, mes, dia };
    }
    throw new ErroEsperado(`a data '${bruto}' não existe no calendário.`);
  }
  return { ano, mes, dia };
}

/** O `indiceDoDiaDaSemana` com a frase do avulso, que fala de data e não de `repeat`. */
function indiceDoDiaDaSemanaOuRecusa(bruto: string, nome: string): number {
  const procurado = normalizar(nome)
    .replace(/-feira$/, '')
    .replace(/\s+feira$/, '');
  const i = DIAS_SEMANA.indexOf(procurado as (typeof DIAS_SEMANA)[number]);
  if (i === -1) {
    throw new ErroEsperado(
      `'${bruto}' não é uma data que eu saiba ler: '${nome}' não é um dia da semana.`,
      `Os dias são: ${DIAS_SEMANA.join(', ')} (com ou sem '-feira'). ` +
        `As outras formas aceitas são: ${FORMAS_DE_DATA.join('; ')}.`,
    );
  }
  return i;
}
