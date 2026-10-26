import { describe, expect, it } from 'vitest';
import { ErroEsperado } from '../src/core/erros.ts';
import {
  deIso,
  diaDaSemana,
  diasDoMes,
  DIAS_SEMANA,
  indiceDoDiaDaSemana,
  MESES,
  paraIso,
  somarDias,
  somarMeses,
  toMs,
  ultimoDiaDoMes,
} from '../src/core/template/datas.ts';
import { nomesDeVariaveis, render, type Valor } from '../src/core/template/placeholders.ts';

describe('placeholders (2.1)', () => {
  const vars = { selo: 'Logos', mes_nome: 'Novembro', aa: '26', n: 3 };

  it('substitui em string, lista e objeto, recursivamente', () => {
    expect(render('{{mes_nome}}/{{aa}}', vars)).toBe('Novembro/26');
    expect(render(['Video #{{n}}', { nome: '{{selo}}' }], vars)).toEqual(['Video #3', { nome: 'Logos' }]);
  });

  it('tolera espaço dentro das chaves, como o Python', () => {
    expect(render('{{ selo }}', vars)).toBe('Logos');
  });

  it('número vira string, não "[object Object]"', () => {
    expect(render('{{n}}', vars)).toBe('3');
  });

  it('o que não é string passa intacto', () => {
    expect(render(7, vars)).toBe(7);
    expect(render(false, vars)).toBe(false);
    expect(render(null, vars)).toBe(null);
  });

  it('variável ausente é ERRO, nunca string vazia', () => {
    const erro = pegarErro(() => render('{{canal}}', vars));
    expect(erro).toBeInstanceOf(ErroEsperado);
    expect(erro.message).toContain("variável 'canal' não informada");
  });

  it('a ordem das chaves do objeto é preservada — é o que casa com o golden', () => {
    const entrada: Valor = { name: '{{selo}}', due_in_days: 0, subtasks: [] };
    expect(Object.keys(render(entrada, vars) as object)).toEqual(['name', 'due_in_days', 'subtasks']);
  });

  it('nomesDeVariaveis devolve na ordem de aparição e sem repetir', () => {
    const t: Valor = {
      list: { name: '{{mes_nome}}/{{aa}}' },
      tasks: [{ name: 'Post {{dia}} de {{mes_nome}}' }],
    };
    expect(nomesDeVariaveis(t)).toEqual(['mes_nome', 'aa', 'dia']);
  });

  it('as nove variáveis dos 5 templates de hoje são achadas', () => {
    const usadas = nomesDeVariaveis({
      a: '{{selo}}{{numero}}{{start}}{{mes}}{{ano}}',
      b: ['{{mes_nome}}', '{{aa}}', '{{dia}}', '{{n}}'],
    });
    expect(usadas).toEqual(['selo', 'numero', 'start', 'mes', 'ano', 'mes_nome', 'aa', 'dia', 'n']);
  });
});

describe('datas (2.2)', () => {
  it('toMs é MEIO-DIA LOCAL, e casa com o golden (▲2)', () => {
    // O valor está em tests/golden/videos-youtube--logos.yaml e em tests/fuso.test.ts.
    expect(toMs({ ano: 2026, mes: 11, dia: 2 })).toBe(1_793_631_600_000);
    // A primeira quinta de nov/2026, que é o `due_date` do Video #1 no golden.
    expect(toMs({ ano: 2026, mes: 11, dia: 5 })).toBe(1_793_890_800_000);
    // E o -10 dias do Roteiro dele.
    expect(toMs(somarDias({ ano: 2026, mes: 11, dia: 5 }, -10))).toBe(1_793_026_800_000);
  });

  it('um caso que FALHARIA em TZ=UTC — é a guarda de ▲2 em forma de asserção', () => {
    // Em UTC, meio-dia de 02/11/2026 é 1793620800000: 3 h a menos. Se esta
    // asserção passar a falhar, o TZ do processo mudou, não o cálculo.
    expect(toMs({ ano: 2026, mes: 11, dia: 2 }) - Date.UTC(2026, 10, 2, 12)).toBe(3 * 3600 * 1000);
  });

  it('somarMeses limita ao fim do mês: 31/03 − 1 mês é 28 ou 29/02', () => {
    expect(somarMeses({ ano: 2026, mes: 3, dia: 31 }, -1)).toEqual({ ano: 2026, mes: 2, dia: 28 });
    expect(somarMeses({ ano: 2028, mes: 3, dia: 31 }, -1)).toEqual({ ano: 2028, mes: 2, dia: 29 });
    expect(somarMeses({ ano: 2026, mes: 1, dia: 31 }, 1)).toEqual({ ano: 2026, mes: 2, dia: 28 });
  });

  it('somarMeses atravessa o ano nos dois sentidos', () => {
    expect(somarMeses({ ano: 2026, mes: 11, dia: 15 }, 2)).toEqual({ ano: 2027, mes: 1, dia: 15 });
    expect(somarMeses({ ano: 2026, mes: 1, dia: 15 }, -1)).toEqual({ ano: 2025, mes: 12, dia: 15 });
    expect(somarMeses({ ano: 2026, mes: 1, dia: 15 }, -13)).toEqual({ ano: 2024, mes: 12, dia: 15 });
  });

  it('somarDias atravessa mês e ano', () => {
    expect(somarDias({ ano: 2026, mes: 11, dia: 30 }, 1)).toEqual({ ano: 2026, mes: 12, dia: 1 });
    expect(somarDias({ ano: 2026, mes: 1, dia: 1 }, -1)).toEqual({ ano: 2025, mes: 12, dia: 31 });
  });

  it('diaDaSemana tem SEGUNDA = 0, como o Python — não domingo = 0', () => {
    // 02/11/2026 é segunda-feira.
    expect(diaDaSemana({ ano: 2026, mes: 11, dia: 2 })).toBe(0);
    expect(DIAS_SEMANA[diaDaSemana({ ano: 2026, mes: 11, dia: 5 })]).toBe('quinta');
    expect(DIAS_SEMANA[diaDaSemana({ ano: 2026, mes: 11, dia: 1 })]).toBe('domingo');
  });

  it('nov/2026 tem 30 dias e 4 quintas — as constantes do ▲6', () => {
    const dias = diasDoMes({ ano: 2026, mes: 11, dia: 1 });
    expect(dias).toHaveLength(30);
    const quintas = dias.filter((d) => DIAS_SEMANA[diaDaSemana(d)] === 'quinta');
    expect(quintas.map((d) => d.dia)).toEqual([5, 12, 19, 26]);
  });

  it('ultimoDiaDoMes acerta fevereiro bissexto e não bissexto', () => {
    expect(ultimoDiaDoMes(2026, 2)).toBe(28);
    expect(ultimoDiaDoMes(2028, 2)).toBe(29);
    expect(ultimoDiaDoMes(2000, 2)).toBe(29);
    expect(ultimoDiaDoMes(1900, 2)).toBe(28);
  });

  it('indiceDoDiaDaSemana aceita acento e o sufixo -feira', () => {
    expect(indiceDoDiaDaSemana('quinta')).toBe(3);
    expect(indiceDoDiaDaSemana('quinta-feira')).toBe(3);
    expect(indiceDoDiaDaSemana('TERÇA')).toBe(1);
    expect(indiceDoDiaDaSemana('terça-feira')).toBe(1);
  });

  it('weekday inválido lista os válidos', () => {
    const erro = pegarErro(() => indiceDoDiaDaSemana('quintou'));
    expect(erro.message).toContain('segunda, terca, quarta, quinta, sexta, sabado, domingo');
  });

  it('ISO vai e volta, e data que não existe é recusada', () => {
    expect(paraIso(deIso('2026-11-01'))).toBe('2026-11-01');
    expect(pegarErro(() => deIso('2026-02-30')).message).toContain('não existe no calendário');
    expect(pegarErro(() => deIso('01/11/2026')).message).toContain('AAAA-MM-DD');
  });

  it('MESES está na ordem do template, com acento', () => {
    expect(MESES[10]).toBe('Novembro');
    expect(MESES[2]).toBe('Março');
    expect(MESES).toHaveLength(12);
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
