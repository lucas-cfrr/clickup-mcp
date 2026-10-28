/**
 * Tarefa 4b.1: o mapa selo → space, **lido do cadastro**.
 *
 * A regra é curta e tem guarda: **nenhum id de space é constante em `src/`.** É
 * dado de equipe (§4.1), e dado de equipe mora em `selos/selos.yaml`, em git. A
 * consequência é a que o P8b descreve: no dia em que o `Logos Publishing` — que é
 * o Logos US, outra operação, e não outro nome do selo `logos` deste cadastro —
 * virar selo daqui, ele entra pelo caminho normal (um selo novo com o
 * `space_padrao` dele) e a dash de status o mostra **sem uma linha de código
 * nova**.
 *
 * E selo sem `space_padrao` é **recusado**, não ignorado. Ignorar daria uma dash
 * que mostra três selos quando o cadastro tem quatro, com os números certos e o
 * recorte errado — o modo de falha mais caro que uma tela de status tem, porque
 * ela continua parecendo completa.
 */
import type { Ambiente } from '../ambiente.ts';
import { ErroEsperado } from '../erros.ts';
import { lerSelos } from './arquivo.ts';
import { normalizar } from './nomes.ts';

export interface SpaceDeSelo {
  readonly slug: string;
  readonly nome: string;
  readonly spaceId: string;
}

/**
 * Os selos pedidos com o space de cada um, ou a recusa que diz onde preencher.
 *
 * Sem `pedidos`, são **todos** os selos do cadastro — que é o que faz a dash
 * acompanhar o arquivo em vez de uma lista em código.
 */
export function spacesDosSelos(ambiente: Ambiente, pedidos?: readonly string[]): readonly SpaceDeSelo[] {
  const selos = lerSelos(ambiente);
  const entradas = Object.entries(selos);

  const escolhidos =
    pedidos === undefined || pedidos.length === 0
      ? entradas
      : pedidos.map((pedido) => {
          const alvo = normalizar(pedido);
          const achado = entradas.find(
            ([slug, selo]) => normalizar(slug) === alvo || normalizar(selo.nome) === alvo,
          );
          if (achado === undefined) {
            throw new ErroEsperado(
              `não existe selo '${pedido}' no cadastro.`,
              `Os selos cadastrados são: ${entradas.map(([slug]) => slug).join(', ')}.`,
            );
          }
          return achado;
        });

  const semSpace = escolhidos.filter(([, selo]) => selo.space_padrao === undefined).map(([slug]) => slug);
  if (semSpace.length > 0) {
    throw new ErroEsperado(
      `${semSpace.length === 1 ? 'o selo' : 'os selos'} ${semSpace.map((s) => `'${s}'`).join(', ')} ` +
        'não tem `space_padrao`, e sem ele não há o que varrer.',
      'O id do space entra pelo delta `definir_space_do_selo`, que gera o commit legível — ou à mão ' +
        `em ${ambiente.caminhoDoCadastro}, no selo, como \`space_padrao: '90177…'\` entre aspas. ` +
        'Para achar o id, rode `arvore` sem argumento: ele vem como `space:<id>`.',
    );
  }

  const porSpace = new Map<string, string>();
  const resultado: SpaceDeSelo[] = [];
  for (const [slug, selo] of escolhidos) {
    const spaceId = selo.space_padrao as string;
    const anterior = porSpace.get(spaceId);
    if (anterior !== undefined) {
      // Dois selos no mesmo space fariam a tarefa contar duas vezes — e o
      // `space.id` de uma tarefa não tem como desempatar.
      throw new ErroEsperado(
        `os selos '${anterior}' e '${slug}' apontam para o mesmo space ${spaceId}.`,
        'A varredura de status conta por space, então a mesma tarefa entraria nos dois selos. ' +
          'Dois selos do mesmo space precisam de outro recorte, que este escopo não tem.',
      );
    }
    porSpace.set(spaceId, slug);
    resultado.push({ slug, nome: selo.nome, spaceId });
  }
  return resultado;
}

/** `space.id` → selo, que é o sentido em que a varredura consulta. */
export function porSpaceId(
  spaces: readonly SpaceDeSelo[],
): ReadonlyMap<string, { readonly slug: string; readonly nome: string }> {
  return new Map(spaces.map((s) => [s.spaceId, { slug: s.slug, nome: s.nome }]));
}
