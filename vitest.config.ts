import { defineConfig } from 'vitest/config';

// TZ é pinado de propósito, e não é detalhe: o cálculo de datas do template usa
// MEIO-DIA LOCAL (`toMs`), então em TZ=UTC todo `due_date` sai 3 h diferente e a
// paridade com os golden files reprova com cara de bug de cálculo. Ver
// tests/golden/README.md e o ▲2 do PLANO-IMPLEMENTACAO.md.
process.env.TZ = 'America/Sao_Paulo';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    environment: 'node',
    env: { TZ: 'America/Sao_Paulo' },
  },
});
