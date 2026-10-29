/**
 * Tarefa 3a.4: quanto este plano custa em requisições, e quanto tempo isso leva.
 *
 * O recurso mais escasso do produto é **100 requisições por minuto por token**
 * (§8), e é ele que decide quanto uma criação demora. Dizer o número **antes**
 * transforma a espera de opaca em prevista — e é com ele que se decide o óbvio:
 * aplicar um selo agora e os outros quatro depois, em vez de disparar 850
 * requisições sem saber.
 *
 * **A fórmula é do ▲6, conferida contra os 21 golden files** — e a lição que o
 * ▲6 registra é que a tabela do §8.1 estava certa na fórmula e errada nas
 * constantes, porque elas eram de um mês de 31 dias com 5 quintas. Então aqui
 * não há constante nenhuma: tudo sai da contagem do plano do mês pedido.
 *
 * Um ponto em que a conta é **pessimista de propósito**: `1 por campo criado`
 * supõe que nenhum campo existe ainda. Quantos existem só se sabe depois do
 * `GET /list/{id}/field`, que é feito na hora de aplicar — e errar para cima faz
 * a estimativa chegar antes, enquanto errar para baixo faz a barra travar nos
 * 90%.
 */
import { RITMO_PADRAO } from '../clickup/balde.ts';
import type { Plano, TarefaDoPlano } from '../template/plano.ts';

export interface DetalheDoCusto {
  readonly lista: number;
  readonly statuses: number;
  readonly conferencia_de_campos: number;
  readonly campos: number;
  readonly tarefas: number;
  readonly checklists: number;
  readonly itens_de_checklist: number;
}

export interface Custo {
  readonly requisicoes: number;
  readonly detalhe: DetalheDoCusto;
  /** `1m31s` — o tempo mínimo no ritmo sustentado. */
  readonly estimativa: string;
  readonly segundos: number;
  readonly teto_por_minuto: number;
  readonly observacao: string;
}

export function contarTarefas(tarefas: readonly TarefaDoPlano[]): {
  tarefas: number;
  checklists: number;
  itens: number;
} {
  let total = 0;
  let checklists = 0;
  let itens = 0;
  const andar = (lista: readonly TarefaDoPlano[]): void => {
    for (const t of lista) {
      total += 1;
      checklists += t.checklists.length;
      for (const c of t.checklists) itens += ((c as { items?: unknown[] }).items ?? []).length;
      andar(t.subtasks);
    }
  };
  andar(tarefas);
  return { tarefas: total, checklists, itens };
}

/**
 * `listaJaExiste` é o destino `list:<id>` da fase 4c: a lista não é criada e os
 * status não são sobrescritos, então as duas linhas da conta vão a zero. Sem
 * isto a estimativa sairia 1 ou 2 requisições acima, e a barra de progresso
 * travaria perto do fim — que é o modo de falha que o ▲6 registra.
 */
export function custoDoPlano(
  plano: Plano,
  ritmoPorMinuto: number = RITMO_PADRAO,
  listaJaExiste = false,
): Custo {
  const c = contarTarefas(plano.tasks);
  const campos = plano.custom_fields?.length ?? 0;

  const detalhe: DetalheDoCusto = {
    lista: listaJaExiste ? 0 : 1,
    // Um `PUT /list/{id}` com `override_statuses` resolve todos os status de uma
    // vez — endpoint não documentado que o cucli já usa (§8.10).
    statuses: !listaJaExiste && plano.statuses && plano.statuses.length > 0 ? 1 : 0,
    // O `GET /list/{id}/field` é UMA vez, não um por campo.
    conferencia_de_campos: campos > 0 ? 1 : 0,
    campos,
    tarefas: c.tarefas,
    checklists: c.checklists,
    itens_de_checklist: c.itens,
  };

  const requisicoes =
    detalhe.lista +
    detalhe.statuses +
    detalhe.conferencia_de_campos +
    detalhe.campos +
    detalhe.tarefas +
    detalhe.checklists +
    detalhe.itens_de_checklist;

  const segundos = Math.ceil((requisicoes / ritmoPorMinuto) * 60);

  return {
    requisicoes,
    detalhe,
    estimativa: comoDuracao(segundos),
    segundos,
    teto_por_minuto: ritmoPorMinuto,
    observacao:
      'a conta supõe que nenhum campo personalizado existe ainda (cada um já existente economiza 1); ' +
      'e o mesmo token é usado pela CLI e pelo dashboard, então pode levar mais.',
  };
}

export function comoDuracao(segundos: number): string {
  if (segundos < 60) return `${segundos}s`;
  const m = Math.floor(segundos / 60);
  const s = segundos % 60;
  return s === 0 ? `${m}m` : `${m}m${String(s).padStart(2, '0')}s`;
}
