/**
 * Tarefa 3a.5, segunda metade: a allowlist de destino de escrita (§7.2).
 *
 * **Sem `CLICKUP_WRITE_SCOPE`, o padrão é só o space de testes.** Produção exige
 * configuração explícita no host, e isso é deliberado: o custo de esquecer de
 * configurar é uma lista no lugar errado, que alguém tem de apagar à mão no
 * ClickUp — e não há ferramenta de apagar neste produto, em nenhuma versão.
 */
import type { Ambiente } from '../ambiente.ts';
import { ErroEsperado } from '../erros.ts';

export interface Destino {
  readonly tipo: 'space' | 'folder';
  readonly id: string;
}

export function parsearDestino(bruto: string): Destino {
  const [tipo, id] = bruto.trim().split(':');
  if ((tipo !== 'space' && tipo !== 'folder') || !id || !/^\d+$/.test(id)) {
    throw new ErroEsperado(
      `'${bruto}' não tem a forma space:<id> ou folder:<id>, com o id só em dígitos.`,
      'Use `arvore` para ver os ids do workspace.',
    );
  }
  return { tipo, id };
}

/**
 * Recusa destino fora da allowlist. A frase diz **o que está permitido**, porque
 * o conserto é configurar a env no host — e sem isso dito, a recusa parece bug.
 */
export function exigirDestinoPermitido(ambiente: Ambiente, bruto: string): Destino {
  const destino = parsearDestino(bruto);
  const permitidos = ambiente.escopoDeEscrita;

  const ok = permitidos.some((p) => p.tipo === destino.tipo && p.id === destino.id);
  if (!ok) {
    throw new ErroEsperado(
      `escrever em ${destino.tipo}:${destino.id} não é permitido por este processo.`,
      `A escrita está liberada em: ${permitidos.map((p) => `${p.tipo}:${p.id}`).join(', ')}. ` +
        'Para mudar, ajuste CLICKUP_WRITE_SCOPE no bloco "env" da config do host (ver README).',
    );
  }
  return destino;
}
