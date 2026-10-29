import { describe, expect, it } from 'vitest';
import { ehErroEsperado } from '../src/core/erros.ts';
import {
  deIso,
  FORMAS_DE_DATA,
  hojeEmSaoPaulo,
  lerExpressaoDeData,
  paraIso,
} from '../src/core/template/datas.ts';

/**
 * As expressões de data do avulso (fase 4c, tarefa 1). **`hoje` é injetado em
 * toda asserção**: um teste que lesse o relógio de verdade passaria hoje e
 * reprovaria numa segunda-feira, e o sintoma seria "teste instável" em vez de
 * "esta forma está errada".
 *
 * O `hoje` escolhido é uma **quarta-feira**, 11/11/2026, de propósito: é o único
 * dia em que `nesta <dia>` e `próxima <dia>` diferem para todos os sete dias e
 * em que `nesta segunda` cai no passado — que é o caso que uma implementação
 * ingênua acerta por acaso.
 */
const QUARTA = deIso('2026-11-11');

const ler = (texto: string, hoje = QUARTA) => paraIso(lerExpressaoDeData(texto, hoje));

describe('lerExpressaoDeData', () => {
  it('AAAA-MM-DD, que não estava no pedido e entra por coerência com o `start`', () => {
    expect(ler('2026-11-14')).toBe('2026-11-14');
    expect(ler('  2027-01-01  ')).toBe('2027-01-01');
  });

  it('dd/mm/aaaa, e dd/mm/aa com o século fixo em 20xx', () => {
    expect(ler('14/11/2026')).toBe('2026-11-14');
    expect(ler('1/3/2027')).toBe('2027-03-01');
    expect(ler('14/11/26')).toBe('2026-11-14');
  });

  it('dd/mm sem ano é a PRÓXIMA ocorrência futura, nunca uma data vencida', () => {
    expect(ler('14/11')).toBe('2026-11-14'); // ainda vem
    expect(ler('11/11')).toBe('2026-11-11'); // hoje conta como futuro
    expect(ler('10/11')).toBe('2027-11-10'); // já passou: ano que vem
    expect(ler('30/01')).toBe('2027-01-30');
  });

  it('29/02 sem ano pula para o próximo ano que tenha o dia', () => {
    expect(ler('29/02')).toBe('2028-02-29');
  });

  it('hoje, amanhã (com e sem acento) e em N dias', () => {
    expect(ler('hoje')).toBe('2026-11-11');
    expect(ler('HOJE')).toBe('2026-11-11');
    expect(ler('amanhã')).toBe('2026-11-12');
    expect(ler('amanha')).toBe('2026-11-12');
    expect(ler('em 3 dias')).toBe('2026-11-14');
    expect(ler('em 1 dia')).toBe('2026-11-12');
    expect(ler('em 30 dias')).toBe('2026-12-11');
  });

  it('`nesta <dia>` é o dia desta semana contando de segunda — e hoje conta', () => {
    expect(ler('nesta quinta')).toBe('2026-11-12');
    expect(ler('nesta quinta-feira')).toBe('2026-11-12');
    expect(ler('nesta sexta')).toBe('2026-11-13');
    expect(ler('nesta quarta')).toBe('2026-11-11'); // hoje é quarta
    expect(ler('nesta segunda')).toBe('2026-11-09'); // já passou, e é o que foi pedido
    expect(ler('nesta terca')).toBe('2026-11-10');
    expect(ler('nesta terça')).toBe('2026-11-10');
    expect(ler('nesta domingo')).toBe('2026-11-15');
  });

  it('`próxima <dia>` é a da semana seguinte, com e sem acento', () => {
    expect(ler('próxima quinta')).toBe('2026-11-19');
    expect(ler('proxima quinta')).toBe('2026-11-19');
    expect(ler('próximo sábado')).toBe('2026-11-21');
    expect(ler('próxima quarta')).toBe('2026-11-18');
  });

  it('pedido numa quinta, `nesta quinta` é hoje e `próxima quinta` é daqui a sete', () => {
    const quinta = deIso('2026-11-12');
    expect(ler('nesta quinta', quinta)).toBe('2026-11-12');
    expect(ler('próxima quinta', quinta)).toBe('2026-11-19');
  });

  it('o que não casa com forma nenhuma é recusa que LISTA as formas aceitas', () => {
    for (const ruim of ['14.11', 'semana que vem', '', 'quinta', '2026/11/14', 'em dias']) {
      try {
        lerExpressaoDeData(ruim, QUARTA);
        expect.unreachable(`'${ruim}' deveria ter sido recusado`);
      } catch (erro) {
        expect(ehErroEsperado(erro), `'${ruim}' falhou fora do esperado: ${String(erro)}`).toBe(true);
        const frase = ehErroEsperado(erro) ? `${erro.frase} ${erro.dica ?? ''}` : '';
        expect(frase).toContain(FORMAS_DE_DATA[0]);
        expect(frase).toContain('nesta');
      }
    }
  });

  it('dia da semana que não existe diz QUAIS são os dias', () => {
    try {
      lerExpressaoDeData('nesta quintou', QUARTA);
      expect.unreachable('deveria ter sido recusado');
    } catch (erro) {
      expect(ehErroEsperado(erro)).toBe(true);
      const frase = ehErroEsperado(erro) ? `${erro.frase} ${erro.dica ?? ''}` : '';
      expect(frase).toContain('segunda, terca, quarta, quinta, sexta, sabado, domingo');
    }
  });

  it('data que não existe no calendário é recusa, não arredondamento', () => {
    expect(() => lerExpressaoDeData('31/02/2026', QUARTA)).toThrow(/não existe no calendário/);
    expect(() => lerExpressaoDeData('14/13/2026', QUARTA)).toThrow(/não existe no calendário/);
  });
});

describe('hojeEmSaoPaulo', () => {
  it('devolve um dia do calendário, e não um Date', () => {
    const d = hojeEmSaoPaulo();
    expect(d).toEqual({
      ano: expect.any(Number) as number,
      mes: expect.any(Number) as number,
      dia: expect.any(Number) as number,
    });
    expect(d.mes).toBeGreaterThanOrEqual(1);
    expect(d.mes).toBeLessThanOrEqual(12);
    expect(paraIso(d)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
