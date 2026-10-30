/**
 * Fase 4d: **quem cobrar**, decidido por função pura.
 *
 * A ferramenta que comenta em tarefa vencida não é arriscada pelo lado técnico —
 * é um `POST` por tarefa. O risco é social: uma rodada mal calibrada manda
 * dezenas de notificações para a equipe e **não tem desfazer**. Daí a seleção
 * morar aqui, longe de rede e de banco, onde um relógio fixo prova o que ela
 * decide: janela, corte, quem fica de fora e em que ordem o teto corta.
 *
 * Cinco decisões deste arquivo, e nenhuma delas se deduz do código:
 *
 * 1. **O limite é dia local e estrito** (armadilha 4). Ele sai de
 *    `diaLocalMais(inicioDoDiaLocal(agora), -corte)`, nunca de
 *    `agora - corte * 86_400_000`: a segunda forma desloca o limite pela hora em
 *    que a pessoa rodou a ferramenta, e às 23h ela cobraria um dia a mais do que
 *    às 8h. A consequência fica **dita na resposta**: vencida há exatamente
 *    `corte` dias **não** entra.
 * 2. **Sem responsável fica de fora, e não como "pulada".** Pulada é tarefa que
 *    seria cobrada e não foi; aqui não há quem cobrar, então ela nunca foi
 *    candidata. O número de tarefas vencidas sem responsável é pergunta da dash
 *    de status (4b), que já o responde.
 * 3. **Uma tarefa com dois responsáveis é UMA linha com duas pessoas.** Duas
 *    linhas seriam dois comentários, que é a mesma pergunta duas vezes na mesma
 *    tarefa — exatamente o dano que esta ferramenta existe para não causar.
 * 4. **Subtarefa fica fora por padrão.** A varredura já pode excluí-la
 *    (`subtasks=false`), e conferir aqui de novo é defesa em profundidade de
 *    graça: os templates deste repo geram até 125 nós, e uma rodada com
 *    subtarefas ligadas vira enxurrada de notificação.
 * 5. **Pessoa sem `username` não é mencionável, e a tarefa em que ninguém é fica
 *    de fora — mas aparece.** A menção desta fase marca por TEXTO (`@nome`), e o
 *    `nome` de um responsável cai em `id 101` quando a API não traz `username`:
 *    `@id 101, essa tarefa já foi concluída?` é comentário publicado que não
 *    marca ninguém, e não existe `descobrar`. Então essas pessoas saem da
 *    menção, e a tarefa que sobra sem nenhuma volta em `semMencao` — não em
 *    silêncio, que é a diferença desta decisão com a decisão 2: ali não há quem
 *    cobrar, aqui há, e o que falta é dado de cadastro que alguém pode consertar.
 *
 * E o que **não** está aqui: `done` e `closed`. Elas não chegam a esta função
 * porque `varrerTarefas` as filtra na origem (▲14) — e é o defeito que o ▲14 já
 * pagou uma vez, quando 289 tarefas prontas foram contadas como vencidas.
 */
import { createHash } from 'node:crypto';
import { canonico } from '../plano/hash.ts';
import {
  diaLocalMais,
  ehMencionavel,
  inicioDoDiaLocal,
  type Mencionavel,
  type TarefaDoClickUp,
} from './tarefas.ts';

/**
 * O corte padrão, em dias: quanto tempo vencida antes de alguém perguntar.
 *
 * **Zero, e isso é aritmética, não descuido.** `corte: N` significa "vencida há
 * **mais** de N dias" — o limite é estrito (ver `selecionarVencidas`), então com
 * `N = 1` a tarefa que venceu **ontem** fica de fora, e com `N = 0` o padrão é
 * "cobra tudo o que já venceu, e o que vence hoje não entra". Era 15 até
 * 30/10/2026, e a primeira rodada real devolveu **0 candidatas** numa lista com
 * seis tarefas atrasadas: um padrão que não cobra nada não é cauteloso, é
 * inútil — a cautela desta fase mora na prévia, no teto de uma por tarefa e no
 * `max_cobrancas`, não em deixar passar o que está atrasado.
 *
 * Quem quer só as antigas pede: `corte: 15` continua querendo dizer 16 dias ou
 * mais.
 */
export const CORTE_PADRAO_DIAS = 0;

/**
 * O teto do corte, em dias — o mesmo 90 que o `janela_dias` de
 * `consultar_status` já usa. Não é limite de API: é o ponto em que "cobrar
 * atrasada" passa a ser "varrer o acervo histórico", que é outra fase (▲16).
 */
export const CORTE_MAXIMO_DIAS = 90;

/** Uma tarefa que **vai** ser cobrada, com tudo que o texto e o registro pedem. */
export interface Candidata {
  readonly taskId: string;
  readonly nome: string;
  readonly spaceId: string;
  readonly lista: string;
  readonly status: string;
  readonly venceEmMs: number;
  readonly diasVencida: number;
  /**
   * As pessoas da tarefa, todas num comentário só. Nunca vazio, e **todas
   * mencionáveis**: ver as decisões 2 e 5.
   */
  readonly pessoas: readonly Mencionavel[];
}

/**
 * O que a seleção devolve: as candidatas e as que **ficaram de fora por não ter
 * quem mencionar**.
 *
 * As segundas são devolvidas, e não descartadas em silêncio, porque a borda as
 * mostra como puladas: tarefa atrasada que nunca vai ser cobrada por um defeito
 * de cadastro de pessoa é exatamente o tipo de coisa que desaparece quando a
 * função pura resolve sozinha.
 */
export interface Selecao {
  readonly candidatas: readonly Candidata[];
  readonly semMencao: readonly { readonly taskId: string; readonly nome: string }[];
}

export function selecionarVencidas(opcoes: {
  readonly tarefas: readonly TarefaDoClickUp[];
  readonly agoraMs: number;
  readonly corteDias: number;
  readonly subtarefas: boolean;
}): Selecao {
  const hoje = inicioDoDiaLocal(opcoes.agoraMs);
  // Dia local, por componente, e estrito: `<` e não `<=`.
  const limite = diaLocalMais(hoje, -opcoes.corteDias);

  const candidatas: Candidata[] = [];
  const semMencao: { taskId: string; nome: string }[] = [];
  for (const t of opcoes.tarefas) {
    if (t.venceEmMs >= limite) continue;
    if (!opcoes.subtarefas && t.ehSubtarefa) continue;
    if (t.responsaveis.length === 0) continue;

    // Decisão 5: quem não tem `username` não é mencionável, e a tarefa em que
    // NINGUÉM é mencionável não vira candidata — ela vai para `semMencao`.
    const pessoas = t.responsaveis.filter(ehMencionavel);
    if (pessoas.length === 0) {
      semMencao.push({ taskId: t.id, nome: t.nome });
      continue;
    }

    candidatas.push({
      taskId: t.id,
      nome: t.nome,
      spaceId: t.spaceId,
      lista: t.lista,
      status: t.status,
      venceEmMs: t.venceEmMs,
      diasVencida: diasVencida(hoje, t.venceEmMs),
      pessoas,
    });
  }

  // A mais atrasada primeiro, que é a ordem em que um teto corta: se alguém
  // estreitar a rodada, o que sobra é o que está esperando há mais tempo.
  return {
    candidatas: candidatas.sort((a, b) => a.venceEmMs - b.venceEmMs || a.taskId.localeCompare(b.taskId)),
    semMencao,
  };
}

/**
 * Quantos dias vencida, contados **entre começos de dia local**.
 *
 * O `round` não é folclore: a diferença entre dois inícios de dia local não é
 * múltipla exata de 24 h quando há transição de horário de verão no meio, e um
 * `floor` devolveria 6 onde se vê 7 no calendário. O Brasil não tem horário de
 * verão desde 2019 — e este número aparece na frase que a pessoa lê, então ele
 * não depende disso continuar verdade.
 */
function diasVencida(hoje: number, venceEmMs: number): number {
  return Math.round((hoje - inicioDoDiaLocal(venceEmMs)) / 86_400_000);
}

/**
 * O hash que amarra **o que foi revisado** ao que vai ser cobrado — o mesmo
 * papel que o `planHash` tem no `aplicar` (§4.2), e o mesmo molde: a impressão
 * digital do token na frente, o JSON canônico depois, `sha256`.
 *
 * Não é o `planHash`: não há `Plano` aqui para ele morder. E o que entra é só o
 * que decide **o que vai ser escrito**: o id da tarefa, os ids das pessoas e o
 * vencimento. Nome de tarefa e nome de pessoa ficam fora pelo motivo de sempre —
 * o id é a autoridade, e alguém renomear a tarefa no ClickUp entre a prévia e a
 * confirmação não muda o comentário que vai sair. O vencimento entra porque
 * **muda**: tarefa que ganhou data nova não é mais a tarefa que foi revisada.
 */
export function hashDaCobranca(candidatas: readonly Candidata[], tokenFp: string): string {
  const paraHash = candidatas.map((c) => ({
    task_id: c.taskId,
    pessoas: c.pessoas.map((p) => p.id),
    vence_em_ms: c.venceEmMs,
  }));
  return createHash('sha256')
    .update(`${tokenFp}\n${canonico(paraHash)}`)
    .digest('hex');
}
