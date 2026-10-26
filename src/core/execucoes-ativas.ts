/**
 * A espera por uma execução — o conserto do que levou um agente real a rodar
 * treze `sleep` em shell (26/10/2026).
 *
 * O problema não era o polling: era **não haver forma de esperar**. `aplicar`
 * devolve na hora (§8.4) e `status_execucao` responde na hora, então a única
 * primitiva de espera que sobrava para quem chama era o shell do host — e um
 * `sleep` em segundo plano não espera nada. O resultado foram treze shells, onze
 * leituras em dois minutos e nove tarefas órfãs para matar no fim.
 *
 * Aqui a espera acontece **dentro da chamada**, e de duas formas, nesta ordem:
 *
 * 1. **A promessa do segundo plano**, quando a execução é deste processo. Acorda
 *    no instante em que ela termina — o prazo é teto, não latência.
 * 2. **Consulta ao registro**, quando não é: a trava é entre processos (§8.6),
 *    então é legítimo esperar por execução que outra janela do host começou. Aí
 *    não há promessa para escutar, e olhar o banco de tempo em tempo é o que
 *    existe. É barato e local, e nunca toca a API.
 *
 * E a espera morre junto com a chamada: o `AbortSignal` que o SDK entrega ao
 * handler aborta o prazo, para cancelar a conversa não deixar o servidor
 * esperando sozinho.
 */
import type { DatabaseSync } from 'node:sqlite';

/** De quanto em quanto tempo o caminho 2 relê o registro. */
const INTERVALO_DE_CONSULTA_MS = 400;

/** O padrão de espera: cabe nos 60 s de tempo-limite do SDK com folga de 2,4×. */
export const ESPERA_PADRAO_S = 20;
/** O máximo aceito. Acima disto, o risco passa a ser o host cortar a chamada. */
export const ESPERA_MAXIMA_S = 50;

export type FimDaEspera = 'terminou' | 'prazo' | 'cancelado' | 'nao-estava-rodando';

const emAndamento = new Map<number, Promise<unknown>>();

/** Guarda a promessa do segundo plano, para a espera poder acordar com ela. */
export function acompanhar(execucaoId: number, trabalho: Promise<unknown>): void {
  const limpando = trabalho.finally(() => {
    if (emAndamento.get(execucaoId) === limpando) emAndamento.delete(execucaoId);
  });
  emAndamento.set(execucaoId, limpando);
}

export function estaRodandoAqui(execucaoId: number): boolean {
  return emAndamento.has(execucaoId);
}

/** Usado pela suíte, e por um `manutencao` que queira saber o que há em voo. */
export function execucoesEmAndamento(): readonly number[] {
  return [...emAndamento.keys()];
}

/**
 * Só para a suíte. O mapa é de módulo, e dois testes no mesmo arquivo veem o
 * mesmo mapa — um trabalho que nunca resolve num teste faria o seguinte achar
 * que a execução é deste processo. Em produção não há o que limpar: `acompanhar`
 * remove a entrada quando a promessa termina.
 */
export function esquecerEmAndamento(): void {
  emAndamento.clear();
}

function statusDe(db: DatabaseSync, execucaoId: number): string | undefined {
  const linha = db.prepare('SELECT status FROM execucoes WHERE id = ?').get(execucaoId) as unknown as
    | { status: string }
    | undefined;
  return linha?.status;
}

export function segundosDeEspera(pedido: number | undefined): number {
  if (pedido === undefined) return ESPERA_PADRAO_S;
  if (!Number.isFinite(pedido) || pedido <= 0) return 0;
  return Math.min(Math.floor(pedido), ESPERA_MAXIMA_S);
}

/**
 * Espera a execução sair de `aplicando`, ou o prazo acabar. Nunca lança: o
 * resultado é informação para o texto da resposta, não erro — uma espera que
 * estourou o prazo não é falha da execução.
 */
export async function esperarExecucao(opcoes: {
  readonly db: DatabaseSync;
  readonly execucaoId: number;
  readonly segundos: number;
  readonly signal?: AbortSignal | undefined;
  /** Para a suíte: substitui o `setTimeout` real. */
  readonly dormir?: (ms: number) => Promise<void>;
}): Promise<FimDaEspera> {
  const { db, execucaoId } = opcoes;
  // Função, e não leitura direta: o `aborted` muda DEPOIS de um `await`, e ler a
  // propriedade uma vez faria o compilador (com razão, pelas regras dele)
  // concluir que ela não muda mais.
  const cancelado = () => opcoes.signal?.aborted === true;

  if (opcoes.segundos <= 0) return statusDe(db, execucaoId) === 'aplicando' ? 'prazo' : 'nao-estava-rodando';
  if (cancelado()) return 'cancelado';

  const status = statusDe(db, execucaoId);
  if (status !== 'aplicando' && status !== 'planejada') return 'nao-estava-rodando';

  const dormir = opcoes.dormir ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const prazo = Date.now() + opcoes.segundos * 1000;

  const trabalho = emAndamento.get(execucaoId);
  if (trabalho !== undefined) {
    // Caminho 1: acorda no instante em que o segundo plano termina.
    const resultado = await Promise.race([
      trabalho.then(() => 'terminou' as const).catch(() => 'terminou' as const),
      dormir(opcoes.segundos * 1000).then(() => 'prazo' as const),
      esperarCancelamento(opcoes.signal),
    ]);
    return resultado;
  }

  // Caminho 2: execução de outro processo — só o registro sabe dela.
  for (;;) {
    if (cancelado()) return 'cancelado';
    const restante = prazo - Date.now();
    if (restante <= 0) return 'prazo';
    await dormir(Math.min(INTERVALO_DE_CONSULTA_MS, restante));
    const agora = statusDe(db, execucaoId);
    if (agora !== 'aplicando' && agora !== 'planejada') return 'terminou';
  }
}

function esperarCancelamento(signal: AbortSignal | undefined): Promise<'cancelado'> {
  if (signal === undefined) return new Promise<'cancelado'>(() => {});
  return new Promise<'cancelado'>((resolver) => {
    if (signal.aborted) {
      resolver('cancelado');
      return;
    }
    signal.addEventListener('abort', () => resolver('cancelado'), { once: true });
  });
}
