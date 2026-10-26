import { z } from 'zod';
import type { ResumoDaManutencao } from '../../core/manutencao.ts';

export const SAIDA = z.object({
  backup: z.string().optional(),
  backup_era_de_hoje: z.boolean(),
  chamadas_apagadas: z.number(),
  execucoes: z.number(),
  itens_de_execucao: z.number(),
  chamadas: z.number(),
  membros_no_cache: z.number(),
  tamanho_do_banco_kb: z.number(),
  backups: z.array(z.string()),
});

export type Saida = z.infer<typeof SAIDA>;

export function comoSaida(r: ResumoDaManutencao): Saida {
  return {
    ...(r.backup === undefined ? {} : { backup: r.backup }),
    backup_era_de_hoje: r.backup_era_de_hoje,
    chamadas_apagadas: r.chamadas_apagadas,
    execucoes: r.execucoes,
    itens_de_execucao: r.itens_de_execucao,
    chamadas: r.chamadas,
    membros_no_cache: r.membros_no_cache,
    tamanho_do_banco_kb: r.tamanho_do_banco_kb,
    backups: [...r.backups],
  };
}

export function comoTexto(s: Saida): string {
  const linhas = [
    s.backup === undefined
      ? 'Backup: NÃO foi possível fazer (confira permissão e espaço em disco).'
      : s.backup_era_de_hoje
        ? `Backup de hoje já existia: ${s.backup}`
        : `Backup feito: ${s.backup}`,
    `Arquivo: ${s.tamanho_do_banco_kb} kB · ${s.execucoes} execução(ões), ${s.itens_de_execucao} escrita(s), ` +
      `${s.chamadas} chamada(s), ${s.membros_no_cache} membro(s) em cache.`,
  ];
  if (s.chamadas_apagadas > 0) {
    linhas.push(
      `${s.chamadas_apagadas} chamada(s) com mais de 90 dias foram apagadas — é a única exceção ` +
        'declarada ao registro append-only, e vale só para o histórico de uso.',
    );
  }
  if (s.backups.length > 1) linhas.push('', `Backups: ${s.backups.slice(0, 5).join(', ')}`);
  return linhas.join('\n');
}
