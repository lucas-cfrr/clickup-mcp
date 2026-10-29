import { spawnSync } from 'node:child_process';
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

/**
 * Fase 4c: as expressões de data do avulso usam `hojeEmSaoPaulo()`, e **não** o
 * `hoje()` do processo. A diferença só aparece quando o processo roda em outro
 * fuso — o que a suíte, pinada em São Paulo (▲2), nunca é.
 *
 * Então a asserção atravessa para um processo filho, com dois fusos **26 horas
 * distantes** um do outro: a essa distância a data local difere em qualquer
 * instante, nunca por acaso. O que isto afirma é o par completo — o dia do
 * processo **muda** com o fuso dele (é disso que o `{{today}}` e os 21 goldens
 * dependem) e `hojeEmSaoPaulo()` **não muda**, porque é o dia de quem pede.
 *
 * O fuso do filho é passado pelo `env` do `spawnSync`, e não por variável na
 * linha de comando, de propósito: a guarda de `.claude/hooks/antes-de-rodar.mjs`
 * recusa a suíte rodada fora do fuso pinado, e é ela que está certa — o que
 * roda fora de São Paulo aqui é um filho de três linhas, nunca o vitest.
 */
describe('hojeEmSaoPaulo não depende do fuso do processo', () => {
  const ler = (fusoDoFilho: string): { hoje: string; sp: string } => {
    const r = spawnSync(
      'node',
      [
        '--experimental-strip-types',
        '-e',
        "import('./src/core/template/datas.ts').then((d) => process.stdout.write(" +
          'JSON.stringify({ hoje: d.paraIso(d.hoje()), sp: d.paraIso(d.hojeEmSaoPaulo()) })))',
      ],
      {
        cwd: new URL('..', import.meta.url).pathname,
        env: { ...process.env, TZ: fusoDoFilho },
        encoding: 'utf8',
      },
    );
    if (r.status !== 0) throw new Error(`o filho em ${fusoDoFilho} falhou: ${r.stderr}`);
    return JSON.parse(r.stdout) as { hoje: string; sp: string };
  };

  it('o dia de São Paulo é o mesmo nos dois fusos, e o dia do processo não', () => {
    const maisCedo = ler('Etc/GMT+12'); // 12 h atrás de UTC
    const maisTarde = ler('Pacific/Kiritimati'); // 14 h à frente

    expect(maisCedo.sp).toBe(maisTarde.sp);
    expect(maisCedo.hoje).not.toBe(maisTarde.hoje);
    // E o dia de São Paulo coincide com no máximo UM dos dois: 26 h de distância
    // não cabem no mesmo dia do calendário.
    expect([maisCedo.hoje, maisTarde.hoje].filter((d) => d === maisCedo.sp).length).toBeLessThan(2);
  });
});
