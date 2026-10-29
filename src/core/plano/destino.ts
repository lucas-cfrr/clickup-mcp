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

/**
 * `list:<id>` chegou na fase 4c, e é o destino da tarefa avulsa: ela quase
 * sempre vai numa lista que **já existe**, e não numa lista nova por execução.
 * A consequência mora no `aplicarPlano`, que pula os passos de criar a lista e
 * de pôr os status nela.
 */
export interface Destino {
  readonly tipo: 'space' | 'folder' | 'list';
  readonly id: string;
}

const TIPOS = ['space', 'folder', 'list'] as const;

export function parsearDestino(bruto: string): Destino {
  const [tipo, id] = bruto.trim().split(':');
  if (!TIPOS.includes(tipo as (typeof TIPOS)[number]) || !id || !/^\d+$/.test(id)) {
    throw new ErroEsperado(
      `'${bruto}' não tem a forma ${TIPOS.map((t) => `${t}:<id>`).join(', ')}, com o id só em dígitos.`,
      '`space:` e `folder:` criam uma lista nova; `list:` escreve numa lista que já existe. ' +
        'Use `arvore` para ver os ids do workspace.',
    );
  }
  return { tipo: tipo as Destino['tipo'], id };
}

/**
 * Recusa destino fora da allowlist. A frase diz **o que está permitido**, porque
 * o conserto é configurar a env no host — e sem isso dito, a recusa parece bug.
 *
 * **O casamento é literal, e `list:` não herda de `space:` nem de `folder:`**
 * (decisão da fase 4c). `space:X` liberado **não** autoriza `list:Y` dentro de
 * `X`: saber se `Y` está dentro de `X` custaria requisição à API e abriria uma
 * porta de escrita que quem configurou a env não escreveu. Quem quer escrever
 * numa lista existente põe `list:<id>` no `CLICKUP_WRITE_SCOPE`.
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
