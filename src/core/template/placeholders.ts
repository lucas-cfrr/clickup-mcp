/**
 * Tarefa 2.1: porte 1:1 do `placeholders.py` — `{{variavel}}` em string, lista e
 * objeto, recursivamente.
 *
 * Duas coisas que parecem detalhe e não são:
 *
 * - **Variável ausente é erro, não string vazia.** Um `{{canal}}` que vira ''
 *   cria lista com nome errado no ClickUp, e ninguém revisa um nome que parece
 *   plausível. É o mesmo princípio do `required` de §5.2.
 * - **`nomesDeVariaveis` devolve na ordem de aparição e sem repetir**, porque é
 *   essa lista que a ferramenta mostra para quem vai preencher — ordem aleatória
 *   num template de 9 variáveis é atrito gratuito.
 */
import { ErroEsperado } from '../erros.ts';

/**
 * O mesmo `\w` do Python... quase: no Python 3 ele é unicode e casaria
 * `{{mês}}`, em JS é ASCII. Nenhuma das 9 variáveis dos 5 templates tem acento,
 * e um nome de variável com acento é coisa a recusar, não a suportar.
 */
const PLACEHOLDER = /\{\{\s*(\w+)\s*\}\}/g;

export type Valor = string | number | boolean | null | Valor[] | { [k: string]: Valor };

export function render(valor: Valor, variaveis: Readonly<Record<string, Valor>>): Valor {
  if (typeof valor === 'string') {
    return valor.replace(PLACEHOLDER, (_, chave: string) => {
      if (!(chave in variaveis)) {
        throw new ErroEsperado(
          `variável '${chave}' não informada.`,
          'Passe o valor em `vars`, ou dê um `default` a ela no template.',
        );
      }
      return String(variaveis[chave]);
    });
  }
  if (Array.isArray(valor)) return valor.map((item) => render(item, variaveis));
  if (valor !== null && typeof valor === 'object') {
    const saida: Record<string, Valor> = {};
    // A ordem das chaves é preservada de propósito: o corpo da tarefa é montado
    // na mesma ordem do Python, e é o que faz o plano comparar com o golden.
    for (const [chave, item] of Object.entries(valor)) saida[chave] = render(item, variaveis);
    return saida;
  }
  return valor;
}

/** Os nomes usados em `valor`, na ordem de aparição e sem repetição. */
export function nomesDeVariaveis(valor: Valor): readonly string[] {
  const achados: string[] = [];
  const andar = (v: Valor): void => {
    if (typeof v === 'string') {
      for (const m of v.matchAll(PLACEHOLDER)) achados.push(m[1] as string);
    } else if (Array.isArray(v)) {
      for (const item of v) andar(item);
    } else if (v !== null && typeof v === 'object') {
      for (const item of Object.values(v)) andar(item);
    }
  };
  andar(valor);
  return [...new Set(achados)];
}
