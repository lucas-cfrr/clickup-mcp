/**
 * O pedaço de `zod` que o cadastro e os templates compartilham: as frases em
 * pt-BR e o caminho do campo legível.
 *
 * Existe porque a mensagem de erro **é interface** aqui — quem lê é quem mantém
 * um YAML à mão, não quem escreveu o código. Duas formatações diferentes para
 * `selos.yaml` e `templates/*.yaml` seriam duas línguas no mesmo produto.
 */
import { z } from 'zod';

// O locale `pt` dá as frases de tipo do zod em pt-BR ("Tipo inválido: esperado
// número, recebido string"). Fica aqui para que **importar este módulo** já
// garanta a configuração — espalhar `z.config` por arquivo é como um deles fica
// de fora e responde em inglês.
z.config(z.locales.pt());

/** `['logos','grade','Copy',0,'id']` → `grade.Copy[0].id`. */
export function campoLegivel(caminho: readonly PropertyKey[]): string {
  let texto = '';
  for (const parte of caminho) {
    if (typeof parte === 'number') texto += `[${parte}]`;
    else texto += texto ? `.${String(parte)}` : String(parte);
  }
  return texto;
}

/**
 * Os problemas de um `safeParse` como frases, uma por linha. `raiz` nomeia o
 * primeiro nível quando ele é significativo (o selo, em `selos.yaml`).
 */
export function problemasDoZod(
  issues: readonly z.core.$ZodIssue[],
  raiz?: (chave: PropertyKey) => string,
): readonly string[] {
  return issues.map((issue) => {
    if (raiz === undefined) {
      const campo = campoLegivel(issue.path);
      return campo ? `campo ${campo}: ${issue.message}` : issue.message;
    }
    const [primeiro, ...resto] = issue.path;
    const onde = primeiro === undefined ? 'a raiz do arquivo' : raiz(primeiro);
    const campo = campoLegivel(resto);
    return campo ? `${onde}, campo ${campo}: ${issue.message}` : `${onde}: ${issue.message}`;
  });
}
