/**
 * Tarefa 3b.4, metade da trava: **uma execução ativa por token** (§8.6).
 *
 * Duas execuções do mesmo token dividem o mesmo teto de 100/min: as duas ficam
 * lentas e nenhuma estimativa vale. A trava é **tabela, não variável em
 * memória**, porque duas janelas do host — ou o Desktop e o Claude Code ao mesmo
 * tempo — são **dois processos** com o mesmo token e o mesmo arquivo.
 *
 * E por ser entre processos, ela precisa saber reconhecer trava **órfã**: o host
 * mata o processo a qualquer momento (§2.4), e uma trava deixada por um processo
 * morto travaria o produto para sempre. O teste é o pid: `kill(pid, 0)` não
 * envia sinal, só pergunta se o processo existe.
 */
import type { DatabaseSync } from 'node:sqlite';
import { agora } from '../lib/db.ts';

export interface TravaTomada {
  readonly tomada: true;
  readonly execucaoId: number;
  liberar(): void;
}

export interface TravaOcupada {
  readonly tomada: false;
  /** A execução que está segurando a trava. */
  readonly execucaoId: number;
  readonly pid: number;
  readonly desde: string;
}

export type Trava = TravaTomada | TravaOcupada;

interface LinhaDaTrava {
  execucao_id: number;
  pid: number;
  desde: string;
}

/** O processo ainda existe? `kill(pid, 0)` pergunta sem enviar sinal. */
function vivo(pid: number): boolean {
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (erro) {
    // EPERM = existe e é de outro usuário; ESRCH = não existe.
    return (erro as { code?: string }).code === 'EPERM';
  }
}

export function tomarTrava(db: DatabaseSync, tokenFp: string, execucaoId: number): Trava {
  const atual = db
    .prepare('SELECT execucao_id, pid, desde FROM trava_execucao WHERE token_fp = ?')
    .get(tokenFp) as unknown as LinhaDaTrava | undefined;

  if (atual !== undefined) {
    if (vivo(atual.pid)) {
      return { tomada: false, execucaoId: atual.execucao_id, pid: atual.pid, desde: atual.desde };
    }
    // Trava órfã: o processo que a tomou não existe mais. Herdar é o certo —
    // deixá-la travaria o produto até alguém mexer no banco à mão.
    db.prepare('DELETE FROM trava_execucao WHERE token_fp = ?').run(tokenFp);
  }

  db.prepare('INSERT INTO trava_execucao (token_fp, execucao_id, pid, desde) VALUES (?, ?, ?, ?)').run(
    tokenFp,
    execucaoId,
    process.pid,
    agora(),
  );

  return {
    tomada: true,
    execucaoId,
    liberar(): void {
      db.prepare('DELETE FROM trava_execucao WHERE token_fp = ? AND execucao_id = ?').run(
        tokenFp,
        execucaoId,
      );
    },
  };
}

/** Quem está com a trava, se alguém estiver. Leitura pura, para o status. */
export function travaAtual(db: DatabaseSync, tokenFp: string): TravaOcupada | undefined {
  const atual = db
    .prepare('SELECT execucao_id, pid, desde FROM trava_execucao WHERE token_fp = ?')
    .get(tokenFp) as unknown as LinhaDaTrava | undefined;
  if (atual === undefined || !vivo(atual.pid)) return undefined;
  return { tomada: false, execucaoId: atual.execucao_id, pid: atual.pid, desde: atual.desde };
}
