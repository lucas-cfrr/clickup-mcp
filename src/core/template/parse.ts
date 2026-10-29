/**
 * Tarefa 2.3: o template em YAML virando objeto validado.
 *
 * A regra que decide o desenho inteiro: **chave não especial é repassada à API
 * como está** (`tags`, `priority`, `assignees`…). Então o schema é *loose* de
 * propósito — o oposto do `selos.yaml`, que é estrito. Os dois estão certos pelo
 * mesmo motivo: no cadastro, chave desconhecida é erro de digitação de quem
 * edita à mão; no template, é a API do ClickUp tendo mais campos do que este
 * projeto conhece, e recusá-los obrigaria a mexer aqui a cada campo novo.
 *
 * O que é validado, e por quê:
 *
 * - **`list:` é obrigatório**, com `name`. Sem isso o §5.1 não se sustenta.
 * - **sem `kind:` É `kind: list`.** `container` fica para §15, e é recusado com a
 *   frase que diz isso em vez de "valor inválido".
 * - **`statuses` exige `open` primeiro e ao menos um `closed`.** É regra do
 *   ClickUp, e a validação aqui (no parse) é mais forte que no Python (que
 *   validava ao montar o plano): template inválido não chega a ser commitado,
 *   porque o CI roda isto sobre `templates/*.yaml`.
 * - **os campos de dia aceitam string**, não só número, porque `due_in_days` pode
 *   trazer `{{...}}` e o parse acontece **antes** do render. A conversão para
 *   inteiro é no `buildPlan`, com a frase que diz qual tarefa e qual campo.
 */
import { parseDocument } from 'yaml';
import { ErroDeValidacao, ErroEsperado } from '../erros.ts';
import { problemasDoZod } from '../validacao.ts';
import { z } from 'zod';

/**
 * Texto obrigatório com **a mesma frase** para ausente e vazio. O `error` só no
 * `.min(1)` deixaria o campo faltando cair na frase genérica do locale, e é
 * justamente o caso comum: quem esquece a chave, não quem a deixa vazia.
 */
function textoObrigatorio(frase: string) {
  return z.string({ error: frase }).min(1, { error: frase });
}

/** Um valor que vira inteiro depois do render (pode ser `{{var}}` agora). */
const DiaRelativo = z.union([z.number(), z.string()]);

const TIPOS_DE_STATUS = ['open', 'custom', 'done', 'closed'] as const;

const Checklist = z.looseObject({
  name: z.string().min(1),
  items: z.array(z.union([z.string(), z.looseObject({ name: z.string().min(1) })])).optional(),
});

export interface EspecDeTarefa {
  readonly name: string;
  /** Vira `corpo['description']`. Chegou na fase 4c, com a tarefa avulsa. */
  readonly descricao?: string | undefined;
  /**
   * `AAAA-MM-DD` **já resolvido**: a expressão (`nesta quinta`, `14/11`) é lida
   * na borda, por `lerExpressaoDeData`, e aqui só chega o dia. O parse é puro e
   * não conhece "hoje" — e um template em YAML pode trazer a data direto.
   */
  readonly vence_em?: string | undefined;
  /** Deslocamento em dias a partir do vencimento da tarefa MÃE, não do `start`. */
  readonly vence_em_dias?: number | string | undefined;
  readonly due_in_days?: number | string | undefined;
  readonly due_in_months?: number | string | undefined;
  readonly start_in_days?: number | string | undefined;
  readonly repeat?: 'days_of_month' | 'weekday_of_month' | undefined;
  readonly weekday?: string | undefined;
  readonly checklists?: readonly z.infer<typeof Checklist>[] | undefined;
  readonly subtasks?: readonly EspecDeTarefa[] | undefined;
  readonly [outra: string]: unknown;
}

const Tarefa: z.ZodType<EspecDeTarefa> = z.lazy(() =>
  z.looseObject({
    name: textoObrigatorio('toda tarefa precisa de um `name` (pode conter {{variavel}})'),
    descricao: z.string().optional(),
    vence_em: z.string().optional(),
    vence_em_dias: DiaRelativo.optional(),
    due_in_days: DiaRelativo.optional(),
    due_in_months: DiaRelativo.optional(),
    start_in_days: DiaRelativo.optional(),
    repeat: z
      .enum(['days_of_month', 'weekday_of_month'], {
        error: "repeat aceita só 'days_of_month' ou 'weekday_of_month'",
      })
      .optional(),
    weekday: z.string().optional(),
    checklists: z.array(Checklist).optional(),
    subtasks: z.array(Tarefa).optional(),
  }),
) as z.ZodType<EspecDeTarefa>;

/** As `vars` tipadas do §5.2. */
const TIPOS_DE_VAR = ['selo', 'date', 'string'] as const;

const EspecDeVar = z.strictObject({
  type: z.enum(TIPOS_DE_VAR, { error: `type de variável aceita só: ${TIPOS_DE_VAR.join(', ')}` }),
  required: z.boolean().optional(),
  default: z.union([z.string(), z.number(), z.boolean()]).optional(),
  /** Vem de `selos.yaml → <selo>.vars` (camada 3 da precedência). */
  from_selo: z.boolean().optional(),
});

const TemplateSchema = z.looseObject({
  kind: z
    .literal('list', {
      error: 'só `kind: list` existe nesta versão; `kind: container` (folder/space) é §15 do escopo',
    })
    .default('list'),
  list: z.looseObject({
    name: textoObrigatorio('a lista precisa de nome: defina `list.name` no template'),
  }),
  vars: z.record(z.string(), EspecDeVar).optional(),
  /** Quais selos este template aceita. `'*'` = todos os cadastrados. */
  selos: z.union([z.literal('*'), z.array(z.string().min(1))]).optional(),
  por_selo: z
    .record(z.string(), z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])))
    .optional(),
  assign_by_selo: z.boolean().optional(),
  /** Compatibilidade (§5.2): lido, com o `file:` ignorado e avisado no plano. */
  assign_by_team: z
    .looseObject({
      file: z.string().optional(),
      key_column: z.string().optional(),
      team: z.string().min(1),
    })
    .optional(),
  custom_fields: z
    .array(
      z.looseObject({
        name: textoObrigatorio('cada campo de custom_fields precisa de `name`'),
        type: textoObrigatorio('cada campo de custom_fields precisa de `type`'),
      }),
    )
    .optional(),
  statuses: z
    .array(
      z.looseObject({
        name: z.string().min(1),
        type: z.enum(TIPOS_DE_STATUS, { error: `type de status aceita só: ${TIPOS_DE_STATUS.join(', ')}` }),
      }),
    )
    .min(1)
    .optional(),
  tasks: z.array(Tarefa).optional(),
});

export type Template = z.infer<typeof TemplateSchema>;

/**
 * Texto YAML → template validado. `origem` só entra na mensagem de erro, e é o
 * que faz a frase dizer **qual arquivo** — num CI que valida cinco, isso é a
 * diferença entre consertar e procurar.
 */
export function parsearTemplate(texto: string, origem: string): Template {
  const documento = parseDocument(texto);
  if (documento.errors.length > 0) {
    throw new ErroEsperado(
      `${origem}: YAML inválido: ${documento.errors.map((e) => e.message).join('; ')}`,
      'Âncora (`&lp`) e alias (`*lp`) são suportados — o template de hoje usa os dois.',
    );
  }

  const bruto: unknown = documento.toJS() ?? {};
  if (typeof bruto !== 'object' || bruto === null || Array.isArray(bruto)) {
    throw new ErroEsperado(`${origem}: o template precisa ser um mapa YAML, com uma seção 'list'.`);
  }
  if (!('list' in bruto)) {
    // A mesma frase do `parse_template` do Python: é o erro mais comum, e o que
    // distingue "arquivo errado" de "template com problema".
    throw new ErroEsperado(
      `${origem}: o template precisa de uma seção 'list'.`,
      'É o corpo do POST /folder/{id}/list — no mínimo `list: {name: ...}`.',
    );
  }

  const r = TemplateSchema.safeParse(bruto);
  if (!r.success) {
    throw new ErroDeValidacao(`${origem} é inválido:`, problemasDoZod(r.error.issues), DICA);
  }

  const t = r.data;
  validarStatuses(t, origem);
  validarRepeticao(t, origem);
  return t;
}

/** Regra do ClickUp: o primeiro status é `open` e existe ao menos um `closed`. */
function validarStatuses(t: Template, origem: string): void {
  if (!t.statuses) return;
  const tipos = t.statuses.map((s) => s.type);
  if (tipos[0] !== 'open' || !tipos.includes('closed')) {
    throw new ErroEsperado(
      `${origem}: o primeiro status precisa ser 'open' e é preciso ao menos um 'closed'.`,
      `Veio: ${tipos.join(', ')}. A tarefa nasce no primeiro status, e sem um 'closed' nada pode ser concluído.`,
    );
  }
}

/** `weekday_of_month` sem `weekday` é o erro que só apareceria ao montar o plano. */
function validarRepeticao(t: Template, origem: string): void {
  const problemas: string[] = [];
  const andar = (tarefas: readonly EspecDeTarefa[], caminho: string): void => {
    for (const [i, tarefa] of tarefas.entries()) {
      const onde = `${caminho}[${i}] (${tarefa.name})`;
      if (tarefa.repeat === 'weekday_of_month' && tarefa.weekday === undefined) {
        problemas.push(`${onde}: repeat weekday_of_month exige 'weekday' (ex.: quinta)`);
      }
      if (tarefa.repeat !== undefined && tarefa.subtasks?.some((s) => s.repeat !== undefined)) {
        problemas.push(`${onde}: repeat dentro de repeat não é suportado`);
      }
      if (tarefa.subtasks) andar(tarefa.subtasks, `${onde}.subtasks`);
    }
  };
  andar(t.tasks ?? [], 'tasks');
  if (problemas.length > 0) throw new ErroDeValidacao(`${origem} é inválido:`, problemas, DICA);
}

const DICA =
  'O formato está no topo de cada arquivo em templates/ e em §5 do PROJETO.md. ' +
  '`validar_template` roda esta mesma validação, e o CI roda sobre os cinco.';
