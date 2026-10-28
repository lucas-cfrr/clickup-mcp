/**
 * O **local padrão de criação**, por selo × template.
 *
 * O buraco que isto fecha estava escrito em dois lugares do repo antes de
 * existir código: o §8.10 do `PROJETO.md` já decidia "destino vindo de
 * `space_padrao` do selo, sem varrer a árvore — a `arvore` é para o humano
 * decidir, não para o plano descobrir", e a descrição de `definir_space_do_selo`
 * já prometia que o space era "o destino padrão de um `aplicar` sem `destino`".
 * Não era: até aqui o destino era 100% argumento humano, recolado a cada
 * `aplicar`, para os cinco selos × cinco templates.
 *
 * **Por que o padrão é por template, e não só o space do selo.** O
 * `space_padrao` é um space, e as listas dos templates nascem dentro de uma
 * **pasta** — é o `--folder <ID>` que ainda está no cabeçalho de uso de cada
 * `templates/*.yaml`. Com só o space, `posts-instagram` e `videos-youtube` do
 * mesmo selo cairiam no mesmo lugar, soltos na raiz.
 *
 * **O que este módulo NÃO faz, de propósito:**
 *
 * - não conhece a allowlist. O padrão **não** é atalho pela guarda do §7.2: quem
 *   resolve passa o resultado por `exigirDestinoPermitido` como passaria um
 *   destino digitado, e é na borda que isso acontece;
 * - não entra no `plan_hash`. O hash é do *plano*, não do *lugar*
 *   (`plano/hash.ts` recebe `plano` + `tokenFp`), e metê-lo ali invalidaria todo
 *   hash já emitido para ganhar pouco — o `aplicar` já exige `confirmar: true` e
 *   agora **ecoa o destino e a origem** na resposta, então o lugar não é mais
 *   implícito mesmo sem estar no hash. Isto é decisão, não pendência;
 * - não confere o id contra a API, pelo mesmo motivo do quinto delta: quem
 *   confere é `arvore`, e o núcleo não fala com a rede (`check:core`).
 */
import type { Ambiente } from '../ambiente.ts';
import { lerSelos } from './arquivo.ts';
import { normalizar } from './nomes.ts';
import { acharSelo } from './schema.ts';

export interface DestinoPadrao {
  /** `space:<id>` ou `folder:<id>`, como vai para `exigirDestinoPermitido`. */
  readonly bruto: string;
  /**
   * De onde ele veio, para ir no texto e no `structuredContent`. É o mesmo
   * princípio do `{valor, origem}` das variáveis (§5.2): padrão que não diz de
   * onde veio é padrão que ninguém consegue conferir.
   */
  readonly origem: string;
}

/**
 * O destino padrão de um template num selo, ou `undefined` quando o cadastro não
 * tem nenhum dos dois campos.
 *
 * Dois degraus, nesta ordem — o terceiro é o argumento da chamada, que ganha dos
 * dois e por isso é resolvido na borda, antes de chegar aqui:
 *
 * 1. `selo.destinos[<template>]` — o destino próprio daquele template;
 * 2. `space:<selo.space_padrao>` — a queda, para o template sem destino próprio.
 *
 * `undefined` é caminho normal, não falha: quem recusa é a borda, que sabe se a
 * chamada é um `planejar` (onde destino é opcional) ou um `aplicar` (onde algum
 * destino é obrigatório).
 */
export function destinoPadrao(ambiente: Ambiente, selo: string, template: string): DestinoPadrao | undefined {
  const selos = lerSelos(ambiente);
  const achado = acharSelo(selos, selo);
  if (achado === undefined) return undefined;

  const dados = selos[achado.slug];
  if (dados === undefined) return undefined;

  // O slug do template é comparado sem acento e sem maiúscula, como todo nome
  // deste cadastro (§4.3): quem escreveu `Posts-Instagram` à mão no YAML não deve
  // descobrir o erro como um destino que nunca casa.
  const alvo = normalizar(template);
  for (const [chave, destino] of Object.entries(dados.destinos ?? {})) {
    if (normalizar(chave) === alvo) {
      return { bruto: destino, origem: `destinos de '${achado.slug}'` };
    }
  }

  if (dados.space_padrao !== undefined) {
    return { bruto: `space:${dados.space_padrao}`, origem: `space_padrao de '${achado.slug}'` };
  }
  return undefined;
}

/**
 * A frase de recusa de quem **precisa** de destino e não achou nenhum: ela nomeia
 * os dois consertos, porque os dois são legítimos — passar o destino nesta chamada
 * é o caminho de quem está criando num lugar avulso, e cadastrar o padrão é o de
 * quem vai repetir isso todo mês.
 */
export const COMO_RESOLVER_O_DESTINO =
  'Há dois caminhos: passe `destino` nesta chamada (o id sai do `arvore`, na forma `space:<id>` ' +
  'ou `folder:<id>`), ou cadastre o padrão com `definir_destino_do_template`, e aí as próximas ' +
  'chamadas deste template neste selo dispensam o argumento.';
