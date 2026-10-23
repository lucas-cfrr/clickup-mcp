import { describe, expect, it } from 'vitest';

/**
 * O teste que existe para falhar quando o `TZ` não estiver pinado (▲2 do plano).
 *
 * O cálculo de datas do template usa MEIO-DIA LOCAL, então o golden file traz
 * `due_date: 1793631600000` para 02/11/2026 — um valor que só sai certo em
 * `America/Sao_Paulo` (-03). Sem esta asserção, um CI com `TZ=UTC` reprovaria a
 * suíte de paridade inteira com sintoma de bug de cálculo, e alguém gastaria uma
 * tarde no lugar errado.
 */
describe('fuso', () => {
  it('o processo roda em America/Sao_Paulo', () => {
    expect(process.env['TZ']).toBe('America/Sao_Paulo');
    expect(new Date().getTimezoneOffset()).toBe(180); // -03:00
  });

  it('meio-dia local de 02/11/2026 é o ms que está no golden', () => {
    const meioDia = new Date(2026, 10, 2, 12, 0, 0, 0).getTime();
    expect(meioDia).toBe(1_793_631_600_000);
  });
});
