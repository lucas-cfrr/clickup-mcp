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
