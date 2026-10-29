/**
 * Tarefa 3b.1: o `node_id`, que é **a chave da retomada** (§8.5).
 *
 * Fechar o host mata o processo (§2.4), e o ClickUp não tem transação para
 * desfazer. Então cada escrita do plano recebe um id estável, gravado junto com
 * o `clickup_id` devolvido — e `retomar_execucao` replaneja, vê o que já tem
 * `clickup_id` para aquele `node_id` e **pula**.
 *
 * **Os ids são posicionais, não baseados em nome, e isso é o ponto.** O
 * `box-do-mes` usa âncoras (`*lp`) que repetem subtarefas com o MESMO nome em
 * tarefas diferentes: `LP Box do Mês/Copy` e `LP Combo Box do Mês/Copy`. Com id
 * por nome, a retomada confundiria as duas e deixaria uma sem criar. Com
 * posição, não há colisão possível — e a posição é estável porque o `buildPlan`
 * é determinístico (é o que a paridade da 2.6 prova).
 */
import type { Plano, TarefaDoPlano } from '../template/plano.ts';

export const NO_DA_LISTA = 'list';
export const NO_DOS_STATUSES = 'list/statuses';
/** A conferência de campos é leitura, mas ganha nó: ela conta no custo (§8.1). */
export const NO_DA_CONFERENCIA_DE_CAMPOS = 'list/fields';

export function noDoCampo(indice: number): string {
  return `list/field[${indice}]`;
}

/** `[0]` → `task[0]`; `[0, 2]` → `task[0]/sub[2]`. Índices de 0, como o código. */
export function noDaTarefa(caminho: readonly number[]): string {
  return caminho.map((i, nivel) => `${nivel === 0 ? 'task' : 'sub'}[${i}]`).join('/');
}

export function noDoChecklist(noDaTarefaPai: string, indice: number): string {
  return `${noDaTarefaPai}/checklist[${indice}]`;
}

export function noDoItem(noDoChecklistPai: string, indice: number): string {
  return `${noDoChecklistPai}/item[${indice}]`;
}

export interface NoDoPlano {
  readonly nodeId: string;
  readonly tipo: 'lista' | 'statuses' | 'campos' | 'campo' | 'tarefa' | 'checklist' | 'item';
  /** O nome legível, para o registro e para a mensagem de progresso. */
  readonly rotulo: string;
}

/**
 * Todos os nós de escrita do plano, na ordem em que o `aplicar` os cria. Serve
 * para o teste provar estabilidade e unicidade, e para `status_execucao` saber o
 * total sem reimplementar a contagem.
 */
export function enumerarNos(plano: Plano, listaJaExiste = false): readonly NoDoPlano[] {
  // Com destino `list:<id>` (fase 4c) a lista não é criada e os status não são
  // tocados: os dois nós **não existem**. E isto não é cosmético — `enumerarNos`
  // é o total que `status_execucao` mostra e o que a retomada conta como
  // faltando. Dois nós que nunca vão ser escritos deixariam toda execução
  // avulsa permanentemente "faltando 2".
  const nos: NoDoPlano[] = listaJaExiste
    ? []
    : [{ nodeId: NO_DA_LISTA, tipo: 'lista', rotulo: String(plano.list['name']) }];

  if (!listaJaExiste && plano.statuses && plano.statuses.length > 0) {
    nos.push({ nodeId: NO_DOS_STATUSES, tipo: 'statuses', rotulo: `${plano.statuses.length} status` });
  }
  if (plano.custom_fields && plano.custom_fields.length > 0) {
    nos.push({ nodeId: NO_DA_CONFERENCIA_DE_CAMPOS, tipo: 'campos', rotulo: 'conferência de campos' });
    plano.custom_fields.forEach((campo, i) => {
      nos.push({
        nodeId: noDoCampo(i),
        tipo: 'campo',
        rotulo: String((campo as Record<string, unknown>)['name'] ?? `campo ${i}`),
      });
    });
  }

  // Nível a nível, que é a ordem de criação: subtarefa só existe depois do id do
  // pai (§8.3). A ordem aqui é a ordem do registro.
  let nivel: { tarefa: TarefaDoPlano; caminho: number[] }[] = plano.tasks.map((tarefa, i) => ({
    tarefa,
    caminho: [i],
  }));

  while (nivel.length > 0) {
    const proximo: { tarefa: TarefaDoPlano; caminho: number[] }[] = [];
    for (const { tarefa, caminho } of nivel) {
      const no = noDaTarefa(caminho);
      nos.push({ nodeId: no, tipo: 'tarefa', rotulo: String(tarefa.corpo['name']) });
      tarefa.checklists.forEach((c, i) => {
        const noC = noDoChecklist(no, i);
        const dados = c as { name?: unknown; items?: unknown[] };
        nos.push({ nodeId: noC, tipo: 'checklist', rotulo: String(dados.name ?? `checklist ${i}`) });
        (dados.items ?? []).forEach((item, j) => {
          nos.push({ nodeId: noDoItem(noC, j), tipo: 'item', rotulo: String(item) });
        });
      });
      tarefa.subtasks.forEach((sub, i) => proximo.push({ tarefa: sub, caminho: [...caminho, i] }));
    }
    nivel = proximo;
  }

  return nos;
}
