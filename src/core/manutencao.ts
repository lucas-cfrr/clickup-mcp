/**
 * Tarefa 3b.6: manutenção do arquivo local — backup datado, retenção e resumo.
 *
 * **O `VACUUM INTO` é a única forma de backup que vale** aqui: ele produz um
 * arquivo consistente mesmo com o banco em uso, sem parar nada. Copiar o `.db`
 * com `cp` enquanto há WAL ativo produz um arquivo que pode não abrir.
 *
 * E a retenção de `chamadas` é a **única exceção declarada** ao "não há `DELETE`
 * nas tabelas de registro" (§6). Ela existe porque `chamadas` é histórico de
 * uso, não procedência: perder a invocação de `listar_selos` de três meses atrás
 * não perde nada que alguém vá precisar. `execucoes` e `execucao_itens` não têm
 * exceção — os gatilhos recusam `DELETE`, e isso é de propósito.
 */
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { Ambiente } from './ambiente.ts';
import { agora } from '../lib/db.ts';

export const DIAS_DE_RETENCAO_DE_CHAMADAS = 90;

export interface ResumoDaManutencao {
  readonly backup: string | undefined;
  readonly backup_era_de_hoje: boolean;
  readonly chamadas_apagadas: number;
  readonly execucoes: number;
  readonly itens_de_execucao: number;
  readonly chamadas: number;
  readonly membros_no_cache: number;
  readonly tamanho_do_banco_kb: number;
  readonly backups: readonly string[];
}

const hojeIso = (quando: string) => quando.slice(0, 10);

export function nomeDoBackup(quando: string): string {
  return `dados-${hojeIso(quando)}.db`;
}

/**
 * O backup do dia, se ainda não houver. É o que o §6 chama de "primeiro boot do
 * dia": uma vez por dia basta, e repetir a cada boot gastaria disco para nada —
 * o host liga e mata o processo muitas vezes por dia.
 */
export function backupDoDia(
  ambiente: Ambiente,
  db: DatabaseSync,
  quando: string = agora(),
): { caminho: string; novo: boolean } {
  const dir = ambiente.diretorioDeBackups;
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const caminho = join(dir, nomeDoBackup(quando));

  if (existsSync(caminho)) return { caminho, novo: false };

  // `VACUUM INTO` não aceita parâmetro: o caminho vai no SQL. Ele vem de
  // `Ambiente.diretorioDeBackups` + data, nunca de entrada de ferramenta.
  db.exec(`VACUUM INTO '${caminho.replace(/'/g, "''")}'`);
  return { caminho, novo: true };
}

export function manutencao(
  ambiente: Ambiente,
  db: DatabaseSync,
  quando: string = agora(),
): ResumoDaManutencao {
  const backup = (() => {
    try {
      return backupDoDia(ambiente, db, quando);
    } catch {
      // Disco cheio ou diretório sem permissão não deve derrubar a manutenção:
      // a retenção e o resumo continuam valendo.
      return undefined;
    }
  })();

  const limite = new Date(Date.parse(quando) - DIAS_DE_RETENCAO_DE_CHAMADAS * 86_400_000).toISOString();
  const apagadas = db.prepare('DELETE FROM chamadas WHERE at < ?').run(limite);

  const conta = (sql: string): number =>
    Number((db.prepare(sql).get() as unknown as { n: number } | undefined)?.n ?? 0);

  let tamanho = 0;
  try {
    tamanho = Math.round(statSync(ambiente.caminhoDoBanco).size / 1024);
  } catch {
    tamanho = 0;
  }

  let backups: string[] = [];
  try {
    backups = readdirSync(ambiente.diretorioDeBackups)
      .filter((n) => n.startsWith('dados-') && n.endsWith('.db'))
      .sort()
      .reverse();
  } catch {
    backups = [];
  }

  return {
    backup: backup?.caminho,
    backup_era_de_hoje: backup !== undefined && !backup.novo,
    chamadas_apagadas: Number(apagadas.changes),
    execucoes: conta('SELECT COUNT(*) AS n FROM execucoes'),
    itens_de_execucao: conta('SELECT COUNT(*) AS n FROM execucao_itens'),
    chamadas: conta('SELECT COUNT(*) AS n FROM chamadas'),
    membros_no_cache: conta('SELECT COUNT(*) AS n FROM clickup_members'),
    tamanho_do_banco_kb: tamanho,
    backups,
  };
}

/** Uma linha por invocação de ferramenta (§6). Barato, e é o histórico de uso. */
export function registrarChamada(
  db: DatabaseSync,
  dados: { ferramenta: string; duracaoMs: number; ok: boolean; erro?: string | undefined },
): void {
  db.prepare('INSERT INTO chamadas (at, ferramenta, duracao_ms, ok, erro) VALUES (?, ?, ?, ?, ?)').run(
    agora(),
    dados.ferramenta,
    Math.max(0, Math.round(dados.duracaoMs)),
    dados.ok ? 1 : 0,
    dados.erro === undefined ? null : dados.erro.slice(0, 500),
  );
}

/** Para o boot: só faz backup se o banco já existir — não cria arquivo por nada. */
export function backupNoBoot(
  ambiente: Ambiente,
  abrir: () => DatabaseSync,
  quando: string = agora(),
): string | undefined {
  if (!existsSync(ambiente.caminhoDoBanco)) return undefined;
  const dir = ambiente.diretorioDeBackups;
  if (existsSync(join(dir, nomeDoBackup(quando)))) return undefined;
  try {
    return backupDoDia(ambiente, abrir(), quando).caminho;
  } catch {
    return undefined;
  }
}

/** Usado só pela suíte: apaga um backup para testar o caminho do "novo". */
export function apagarBackup(ambiente: Ambiente, nome: string): void {
  try {
    unlinkSync(join(ambiente.diretorioDeBackups, nome));
  } catch {
    // não existir é o estado desejado
  }
}
