/**
 * Tarefa 3a.5: o `plan_hash`, que amarra **o que foi revisado** ao que vai ser
 * criado.
 *
 * O problema que ele resolve: entre `planejar` e `aplicar` o mundo muda — alguém
 * edita o template, mexe na grade do selo, ou o `aplicar` chega com outro token.
 * Sem o hash, o que foi aplicado não é o que foi revisado e **não há erro em
 * lugar nenhum** (§4.2).
 *
 * Duas decisões sobre o que entra no hash:
 *
 * 1. **A impressão digital do token entra.** Dois tokens alcançam coisas
 *    diferentes, e um plano revisado com o token de uma pessoa não é o mesmo
 *    plano para outra. É isso que faz `aplicar` recusar hash de outro token.
 * 2. **`nome` e `rotulo` das pessoas NÃO entram; só os ids.** O id é a
 *    autoridade (§4.2): se alguém muda o `username` no ClickUp, o que vai ser
 *    criado é idêntico, e invalidar o plano por isso seria obrigar a replanejar
 *    por uma mudança que não muda nada. Pelo mesmo motivo os `avisos` ficam
 *    fora: são texto para quem lê.
 */
import { createHash } from 'node:crypto';
import type { Plano, TarefaDoPlano } from '../template/plano.ts';

/** JSON determinístico: chaves em ordem, em qualquer nível. */
export function canonico(valor: unknown): string {
  if (valor === null || typeof valor !== 'object') return JSON.stringify(valor) ?? 'null';
  if (Array.isArray(valor)) return `[${valor.map(canonico).join(',')}]`;
  const chaves = Object.keys(valor as Record<string, unknown>).sort();
  const partes = chaves.map((k) => `${JSON.stringify(k)}:${canonico((valor as Record<string, unknown>)[k])}`);
  return `{${partes.join(',')}}`;
}

/** Só o que decide o que será criado. */
function paraHash(plano: Plano): unknown {
  const tarefa = (t: TarefaDoPlano): unknown => ({
    corpo: t.corpo,
    assignees: t.assignees,
    checklists: t.checklists,
    subtasks: t.subtasks.map(tarefa),
  });
  return {
    list: plano.list,
    custom_fields: plano.custom_fields ?? null,
    statuses: plano.statuses ?? null,
    tasks: plano.tasks.map(tarefa),
  };
}

export function planoCanonico(plano: Plano): string {
  return canonico(paraHash(plano));
}

export function planHash(plano: Plano, tokenFp: string): string {
  return createHash('sha256')
    .update(`${tokenFp}\n${planoCanonico(plano)}`)
    .digest('hex');
}
