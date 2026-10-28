/**
 * Tarefa 1.1: o `zod` do `selos.yaml`, com mensagem em pt-BR que diz **arquivo,
 * selo e campo** (§4.1). YAML inválido não pode virar erro no meio de um plano —
 * então tudo que este arquivo recusa, recusa no carregamento.
 *
 * A validação tem duas metades, de propósito. A forma é do `zod`; as regras de
 * cadastro (tamanho de linha, slug repetido, id repetido na célula) são checadas
 * à mão depois, porque a frase importa mais que a economia de código: "linha 'A'
 * tem menos de 3 caracteres" não explica nada, e "atribuiria essas pessoas a
 * todas as tarefas do template" explica.
 */
import { z } from 'zod';
import { ErroDeValidacao } from '../erros.ts';
import { problemasDoZod } from '../validacao.ts';
import { normalizar } from './nomes.ts';

/**
 * Nome de linha mais curto que isto é recusado: o casamento é por "contém"
 * (§4.3), e uma linha `A` atribuiria aquelas pessoas a **todas** as tarefas do
 * template.
 */
export const MINIMO_DE_LINHA = 3;

const PessoaSchema = z.strictObject({
  id: z.int().positive(),
  nome: z.string().trim().min(1),
  /**
   * O que estava escrito no cadastro de origem (▲1 do plano). `id` é autoridade,
   * `nome` é o rótulo de hoje no ClickUp, e `rotulo` é o texto de onde a pessoa
   * veio — sem ele a projeção `id → nome` não reproduz o `assignee_names` do
   * golden, porque `Emily` e `Emily Lima` são dois rótulos da MESMA pessoa.
   * Ausente, vale o `nome`.
   */
  rotulo: z.string().trim().min(1).optional(),
});

const SeloSchema = z.strictObject({
  nome: z.string().trim().min(1),
  space_padrao: z
    .string()
    .regex(/^\d+$/, { error: 'o id de space do ClickUp é só dígitos, entre aspas' })
    .optional(),
  vars: z.record(z.string(), z.string()).optional(),
  /**
   * O local padrão de criação, por template: slug do template → `space:<id>` ou
   * `folder:<id>`.
   *
   * É mais fino que o `space_padrao` de propósito, e o motivo é o cabeçalho dos
   * próprios templates: as listas nascem dentro de uma **pasta**
   * (`cucli list create … --folder <ID>`), não soltas na raiz do space. Sem este
   * mapa, o único padrão possível seria o space, e `posts-instagram` e
   * `videos-youtube` do mesmo selo cairiam no mesmo lugar.
   *
   * A chave é o slug do arquivo em `templates/`, e **não é conferida aqui**: o
   * núcleo do cadastro não lê `templates/`. Quem recusa slug desconhecido é o
   * delta, na borda, e quem avisa que um slug sumiu é `conferir_selos`.
   */
  destinos: z
    .record(
      z.string(),
      z.string().regex(/^(space|folder):\d+$/, {
        error: 'o destino tem a forma space:<id> ou folder:<id>, com o id só em dígitos',
      }),
    )
    .optional(),
  /** Linha sem ninguém **fica** com célula vazia, não desaparece (§4.3). */
  grade: z.record(z.string(), z.array(PessoaSchema)),
});

const ArquivoSchema = z.record(z.string(), SeloSchema);

export type Pessoa = z.infer<typeof PessoaSchema>;
export type Selo = z.infer<typeof SeloSchema>;
export type ArquivoDeSelos = z.infer<typeof ArquivoSchema>;

export interface SeloAchado {
  readonly slug: string;
  readonly nome: string;
}

/**
 * Acha um selo por **slug ou por nome**, sem diferenciar acento e maiúscula
 * (§4.3). É a busca única: `planejar` aceita `logos`, `Logos` e `RealPolitik`,
 * e qualquer ferramenta que compare o texto pedido com a chave do arquivo
 * acabaria mais estrita que o resto do produto — em silêncio, porque não achar
 * um selo por grafia não parece erro, parece "não tem nada lá".
 */
export function acharSelo(selos: ArquivoDeSelos, pedido: string): SeloAchado | undefined {
  const alvo = normalizar(pedido);
  for (const [slug, selo] of Object.entries(selos)) {
    if (normalizar(slug) === alvo || normalizar(selo.nome) === alvo) return { slug, nome: selo.nome };
  }
  return undefined;
}

/** O rótulo de origem, com o `nome` de hoje como queda (▲1). */
export function rotuloDe(pessoa: Pessoa): string {
  return pessoa.rotulo ?? pessoa.nome;
}

/**
 * Valida o cadastro inteiro e devolve o objeto tipado, ou lança
 * `ErroDeValidacao` com **todos** os problemas — nunca só o primeiro (§7.6): um
 * arquivo de cadastro com três erros não deve exigir três rodadas para consertar.
 */
export function validarSelos(dados: unknown, caminho: string): ArquivoDeSelos {
  const problemas: string[] = [];

  const r = ArquivoSchema.safeParse(dados);
  if (!r.success) {
    problemas.push(...problemasDoZod(r.error.issues, (slug) => `selo '${String(slug)}'`));
    throw new ErroDeValidacao(`o cadastro de selo em ${caminho} está inválido:`, problemas, DICA_DO_FORMATO);
  }

  const selos = r.data;

  const slugsVistos = new Map<string, string>();
  for (const [slug, selo] of Object.entries(selos)) {
    const normalizado = normalizar(slug);
    const anterior = slugsVistos.get(normalizado);
    if (anterior !== undefined) {
      problemas.push(
        `selos '${anterior}' e '${slug}' são o mesmo nome sem acento e sem maiúscula: ` +
          'o selo é achado assim (§4.3), então os dois seriam ambíguos',
      );
    } else {
      slugsVistos.set(normalizado, slug);
    }

    // O slug do template não é conferido contra `templates/` aqui (o núcleo do
    // cadastro não lê o diretório), mas chave vazia e chave repetida são erro de
    // digitação que custa um destino que nunca casa — e em silêncio, porque a
    // queda para `space_padrao` faz o plano continuar funcionando no lugar errado.
    const templatesVistos = new Map<string, string>();
    for (const [template, destino] of Object.entries(selo.destinos ?? {})) {
      const slugDoTemplate = template.trim();
      if (slugDoTemplate.length === 0) {
        problemas.push(
          `selo '${slug}', campo destinos: há uma chave vazia (destino '${destino}'), e chave ` +
            'vazia não casa com nenhum template',
        );
        continue;
      }

      const normalizadoDoTemplate = normalizar(slugDoTemplate);
      const templateAnterior = templatesVistos.get(normalizadoDoTemplate);
      if (templateAnterior !== undefined) {
        problemas.push(
          `selo '${slug}', campo destinos: '${templateAnterior}' e '${template}' são o mesmo ` +
            'template sem acento e sem maiúscula, e só um dos dois destinos valeria',
        );
      } else {
        templatesVistos.set(normalizadoDoTemplate, slugDoTemplate);
      }
    }

    const linhasVistas = new Map<string, string>();
    for (const [linha, pessoas] of Object.entries(selo.grade)) {
      const nomeDaLinha = linha.trim();
      if (nomeDaLinha.length < MINIMO_DE_LINHA) {
        problemas.push(
          `selo '${slug}', linha '${linha}': nome de linha precisa de pelo menos ${MINIMO_DE_LINHA} ` +
            'caracteres, porque o casamento é por "contém" — uma linha dessas atribuiria essas ' +
            'pessoas a todas as tarefas do template',
        );
      }

      const normalizada = normalizar(nomeDaLinha);
      const linhaAnterior = linhasVistas.get(normalizada);
      if (linhaAnterior !== undefined) {
        problemas.push(
          `selo '${slug}': linhas '${linhaAnterior}' e '${linha}' são a mesma sem acento e sem ` +
            'maiúscula, e as duas casariam com a mesma tarefa',
        );
      } else {
        linhasVistas.set(normalizada, linha);
      }

      const idsVistos = new Set<number>();
      for (const pessoa of pessoas) {
        if (idsVistos.has(pessoa.id)) {
          problemas.push(
            `selo '${slug}', campo grade.${linha}: o id ${pessoa.id} (${pessoa.nome}) aparece duas ` +
              'vezes na mesma célula',
          );
        }
        idsVistos.add(pessoa.id);
      }
    }
  }

  if (problemas.length > 0) {
    throw new ErroDeValidacao(`o cadastro de selo em ${caminho} está inválido:`, problemas, DICA_DO_FORMATO);
  }
  return selos;
}

const DICA_DO_FORMATO =
  'O formato está documentado no topo do próprio arquivo e em §4.1 do PROJETO.md. ' +
  'Para desfazer uma edição à mão:  git checkout -- selos/selos.yaml';
