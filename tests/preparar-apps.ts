/**
 * O `globalSetup` do vitest: constrói os apps antes da suíte.
 *
 * Existe porque duas guardas leem o HTML **construído** — tests/apps.test.ts e o
 * `diagnostico_de_app` de tests/contrato-de-saida.test.ts — e `pnpm test` sem
 * `pnpm build` antes faria as duas reprovarem por motivo falso ("falta
 * dist/apps/"), que é o jeito mais rápido de uma guarda perder credibilidade e
 * ser desligada.
 *
 * Construir sempre, em vez de só quando falta, é de propósito: artefato velho
 * faria a guarda aprovar um app que não é o que está no repositório — o mesmo
 * motivo que faz tests/contrato-de-saida.test.ts rodar de `src/` e não de
 * `dist/`.
 */
import { execFileSync } from 'node:child_process';

export default function preparar(): void {
  execFileSync(process.execPath, [new URL('../scripts/construir-apps.mjs', import.meta.url).pathname], {
    cwd: new URL('..', import.meta.url).pathname,
    stdio: 'pipe',
  });
}
