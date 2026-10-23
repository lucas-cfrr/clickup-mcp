import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Os golden files são a especificação executável do porte (tarefa 2.6 do plano),
 * e o risco deles não é ficarem errados — é alguém **reformatá-los** sem querer
 * e a paridade passar a comparar o TS contra ele mesmo.
 *
 * Já aconteceu uma vez, em 23/10/2026, com o formatador rodando sobre `tests/`.
 * Daí: `.prettierignore` barra o formatador, e este teste é a rede embaixo.
 */
const DIR = join(new URL('.', import.meta.url).pathname, 'golden');

function manifesto(): Map<string, string> {
  const texto = readFileSync(join(DIR, 'SHA256SUMS'), 'utf8');
  const mapa = new Map<string, string>();
  for (const linha of texto.trim().split('\n')) {
    const [sha, nome] = linha.trim().split(/\s+/);
    if (sha && nome) mapa.set(nome, sha);
  }
  return mapa;
}

describe('golden files', () => {
  const esperado = manifesto();

  it('são 21: 4 templates com selo × 5 selos, mais o sprint (que não varia por selo)', () => {
    const arquivos = readdirSync(DIR).filter((n) => n.endsWith('.yaml'));
    expect(arquivos).toHaveLength(21);
    expect(arquivos).toContain('sprint.yaml');
    expect(esperado.size).toBe(21);
  });

  it('nenhum foi alterado desde a geração', () => {
    const divergentes: string[] = [];
    for (const [nome, sha] of esperado) {
      const atual = createHash('sha256')
        .update(readFileSync(join(DIR, nome)))
        .digest('hex');
      if (atual !== sha) divergentes.push(nome);
    }
    expect(
      divergentes,
      'golden alterado: se foi de propósito, regere pelo README e atualize SHA256SUMS',
    ).toEqual([]);
  });
});
