/**
 * Tarefa 3b.3: o registro de execução — `execucoes` + uma linha de
 * `execucao_itens` **por escrita** no ClickUp.
 *
 * É o que torna três coisas possíveis, e nenhuma delas é auditoria por papel:
 * **retomada** (§8.5, pelo par `node_id` → `clickup_id`), **limpeza manual**
 * quando a retomada não é desejada, e a **junção com o dashboard** (§11.2, pelo
 * `clickup_id` que o ClickUp devolveu).
 *
 * Duas regras do schema que o código aqui respeita, e que valem dizer:
 *
 * - `execucao_itens` é **append-only por gatilho**: não há `UPDATE` nem
 *   `DELETE`. Um item escrito errado é corrigido por **outro item**, não por
 *   reescrita — registro reescrito por acidente é procedência perdida.
 * - `execucoes` aceita `UPDATE` **só** de `status`, `requisicoes` e
 *   `terminada_em` (▲7). Qualquer outra coluna aborta com frase, porque
 *   `template_sha`, `plan_hash` e `token_fp` são o que a procedência **afirma**.
 */
import type { DatabaseSync } from 'node:sqlite';
import { agora } from '../lib/db.ts';

export type EstadoDoItem = 'ok' | 'erro' | 'incerto';
export type StatusDaExecucao = 'planejada' | 'aplicando' | 'concluida' | 'parcial' | 'falhou';

export interface ItemDoRegistro {
  readonly nodeId: string;
  readonly verbo: 'POST' | 'PUT' | 'DELETE';
  readonly caminho: string;
  readonly estado: EstadoDoItem;
  readonly corpoResumo?: string | undefined;
  readonly http?: number | undefined;
  readonly clickupId?: string | undefined;
  readonly duracaoMs?: number | undefined;
  readonly erro?: string | undefined;
}

export interface Registro {
  readonly execucaoId: number;
  /** Grava uma escrita. Devolve o `seq` dela. */
  item(dados: ItemDoRegistro): number;
  /** Soma uma requisição ao contador que `status_execucao` lê (§8.4). */
  contarRequisicoes(quantas: number): void;
  marcarAplicando(): void;
  finalizar(status: StatusDaExecucao): void;
  /** O `clickup_id` já criado para este nó, se houver — a consulta da retomada. */
  idJaCriado(nodeId: string): string | undefined;
  /**
   * O nó já foi feito com sucesso, mesmo sem id? É o caso da conferência de
   * campos, que é leitura e não devolve id — e sem isto a retomada a repetiria
   * e a contagem de escritas cresceria a cada tentativa.
   */
  jaFeito(nodeId: string): boolean;
  /** Os nós que ficaram `incerto`: a retomada reconcilia estes (§8.8). */
  nosIncertos(): readonly string[];
}

export interface DadosDaExecucao {
  /** O slug do template, ou o sentinela `(avulso)` da fase 4c. */
  readonly template: string;
  readonly templateSha: string;
  /**
   * A espec de uma execução avulsa, em JSON canônico. Ausente nas de template:
   * lá o plano é remontado do arquivo, e aqui não há arquivo a reler.
   */
  readonly espec?: string | undefined;
  readonly selo: string;
  /** JSON com valor **e origem** de cada variável (§5.2). */
  readonly vars: string;
  readonly planHash: string;
  readonly destino: string;
  readonly dryRun: boolean;
  readonly tokenFp: string;
  readonly host?: string | undefined;
  readonly soUsuario?: string | undefined;
}

export function abrirExecucao(db: DatabaseSync, dados: DadosDaExecucao, quando: string = agora()): Registro {
  const r = db
    .prepare(
      `INSERT INTO execucoes
         (template, template_sha, espec, selo, vars, plan_hash, destino, dry_run, token_fp, host,
          so_usuario, status, requisicoes, criada_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'planejada', 0, ?)`,
    )
    .run(
      dados.template,
      dados.templateSha,
      dados.espec ?? null,
      dados.selo,
      dados.vars,
      dados.planHash,
      dados.destino,
      dados.dryRun ? 1 : 0,
      dados.tokenFp,
      dados.host ?? null,
      dados.soUsuario ?? null,
      quando,
    );

  return registroDe(db, Number(r.lastInsertRowid));
}

export function registroDe(db: DatabaseSync, execucaoId: number): Registro {
  const inserir = db.prepare(
    `INSERT INTO execucao_itens
       (execucao_id, seq, node_id, verbo, caminho, corpo_resumo, http, clickup_id, duracao_ms, erro, estado, at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const proximoSeq = db.prepare(
    'SELECT COALESCE(MAX(seq), -1) + 1 AS proximo FROM execucao_itens WHERE execucao_id = ?',
  );
  const buscarId = db.prepare(
    `SELECT clickup_id FROM execucao_itens
      WHERE execucao_id = ? AND node_id = ? AND estado = 'ok' AND clickup_id IS NOT NULL
      ORDER BY seq DESC LIMIT 1`,
  );
  const buscarFeito = db.prepare(
    "SELECT 1 AS sim FROM execucao_itens WHERE execucao_id = ? AND node_id = ? AND estado = 'ok' LIMIT 1",
  );
  const somar = db.prepare('UPDATE execucoes SET requisicoes = requisicoes + ? WHERE id = ?');
  const mudarStatus = db.prepare('UPDATE execucoes SET status = ? WHERE id = ?');
  const terminar = db.prepare('UPDATE execucoes SET status = ?, terminada_em = ? WHERE id = ?');
  const incertos = db.prepare(
    `SELECT node_id FROM execucao_itens i
      WHERE execucao_id = ? AND estado = 'incerto'
        AND NOT EXISTS (
          SELECT 1 FROM execucao_itens ok
           WHERE ok.execucao_id = i.execucao_id AND ok.node_id = i.node_id AND ok.estado = 'ok')
      ORDER BY seq`,
  );

  return {
    execucaoId,

    item(dados: ItemDoRegistro): number {
      const seq = Number((proximoSeq.get(execucaoId) as unknown as { proximo: number }).proximo);
      inserir.run(
        execucaoId,
        seq,
        dados.nodeId,
        dados.verbo,
        dados.caminho,
        dados.corpoResumo ?? null,
        dados.http ?? null,
        dados.clickupId ?? null,
        dados.duracaoMs ?? null,
        // A frase do erro é guardada truncada: o registro é procedência, não log.
        dados.erro === undefined ? null : dados.erro.slice(0, 500),
        dados.estado,
        agora(),
      );
      return seq;
    },

    contarRequisicoes(quantas: number): void {
      if (quantas > 0) somar.run(quantas, execucaoId);
    },

    marcarAplicando(): void {
      mudarStatus.run('aplicando', execucaoId);
    },

    finalizar(status: StatusDaExecucao): void {
      terminar.run(status, agora(), execucaoId);
    },

    idJaCriado(nodeId: string): string | undefined {
      const linha = buscarId.get(execucaoId, nodeId) as unknown as { clickup_id: string } | undefined;
      return linha?.clickup_id;
    },

    jaFeito(nodeId: string): boolean {
      return buscarFeito.get(execucaoId, nodeId) !== undefined;
    },

    nosIncertos(): readonly string[] {
      return (incertos.all(execucaoId) as unknown as { node_id: string }[]).map((l) => l.node_id);
    },
  };
}

/**
 * Fase 4d: o registro de cobrança, e o **teto de uma por tarefa**.
 *
 * Não reusa `execucoes` de propósito: ela exige `template`, `template_sha`,
 * `vars`, `plan_hash` e `destino` todos `NOT NULL`, e uma cobrança não tem
 * template nenhum — preencher com sentinela mentiria na coluna de procedência,
 * que é a razão de `template_sha` existir. E `cobrancas` é append-only pelos
 * dois gatilhos: aqui o `DELETE` é o mais perigoso dos dois, porque apagar uma
 * linha devolve a tarefa à fila e a pessoa recebe a mesma pergunta outra vez.
 */
export interface DadosDaCobranca {
  readonly taskId: string;
  readonly spaceId: string;
  readonly selo: string;
  /** Os ids mencionados, na ordem em que entraram no comentário. */
  readonly pessoas: readonly number[];
  /** `AAAA-MM-DD`, o dia local do vencimento. */
  readonly venceuEm: string;
  readonly diasVencida: number;
  readonly estado: EstadoDoItem;
  readonly commentId?: string | undefined;
  readonly http?: number | undefined;
  readonly mencaoResolvida?: boolean | undefined;
  readonly erro?: string | undefined;
  readonly tokenFp: string;
}

export function registrarCobranca(db: DatabaseSync, dados: DadosDaCobranca, quando: string = agora()): void {
  db.prepare(
    `INSERT INTO cobrancas
       (task_id, space_id, selo, pessoas, venceu_em, dias_vencida, comment_id, http, estado,
        mencao_resolvida, erro, token_fp, at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    dados.taskId,
    dados.spaceId,
    dados.selo,
    JSON.stringify(dados.pessoas),
    dados.venceuEm,
    dados.diasVencida,
    dados.commentId ?? null,
    dados.http ?? null,
    dados.estado,
    dados.mencaoResolvida === undefined ? null : dados.mencaoResolvida ? 1 : 0,
    dados.erro === undefined ? null : dados.erro.slice(0, 500),
    dados.tokenFp,
    quando,
  );
}

/**
 * A cobrança anterior desta tarefa, se houver — **a consulta do teto**.
 *
 * `ok` e `incerto` contam; `erro` não. É a decisão de 29/10/2026: um 4xx não
 * postou nada e a tarefa continua nunca cobrada, mas `incerto` é comentário que
 * **talvez** saiu, e perguntar de novo é o dano que esta fase existe para não
 * causar. Devolve a data porque a prévia mostra *quando* foi cobrada: "pulada"
 * sem data é a ferramenta omitindo o que decidiu.
 */
export function jaCobrada(
  db: DatabaseSync,
  taskId: string,
): { readonly at: string; readonly estado: EstadoDoItem } | undefined {
  const linha = db
    .prepare(
      `SELECT at, estado FROM cobrancas
        WHERE task_id = ? AND estado IN ('ok', 'incerto')
        ORDER BY at LIMIT 1`,
    )
    .get(taskId) as unknown as { at: string; estado: EstadoDoItem } | undefined;
  return linha;
}
