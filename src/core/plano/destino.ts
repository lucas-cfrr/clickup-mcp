/**
 * O destino de escrita: `space:<id>`, `folder:<id>` ou `list:<id>`.
 *
 * Não há allowlist: o `CLICKUP_WRITE_SCOPE` foi retirado em 11/11/2026. Qualquer destino
 * de forma válida é aceito, e o freio antes de escrever é o par `plan_hash` + `confirmar`.
 */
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
