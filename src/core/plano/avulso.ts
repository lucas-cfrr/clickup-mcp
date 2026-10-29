/**
 * Fase 4c: a **espec efêmera** — um pedido pontual virando o mesmo `Template`
 * que o `parse.ts` produz ao ler YAML.
 *
 * O desenho em uma frase: **template efêmero, e não uma segunda porta de
 * escrita.** A ferramenta monta aqui, em memória, a estrutura que o `buildPlan`
 * já sabe consumir, e entra no caminho que existe — `buildPlan` → `aplicarPlano`.
 * É por isso que as seis garantias daquele caminho continuam valendo sem
 * nenhuma reimplementação: `plan_hash`, custo impresso antes, allowlist de
 * destino, trava + balde, registro append-only e reconciliação de incertos. Uma
 * `criar_tarefa` que faz `POST /list/{id}/task` direto não tem nenhuma delas —
 * e uma falha no meio deixaria a mãe criada e metade das filhas, sem nada que
 * soubesse retomar.
 *
 * O que **não** acontece aqui: nenhum arquivo é escrito em `templates/`, nada
 * entra no cadastro em git, e a espec não deixa template atrás. Ela existe pelo
 * tempo de uma execução, e a procedência dela é o `sha` do canônico (§4c.5).
 *
 * Este módulo é puro, como todo `src/core/`: as expressões de data são lidas
 * contra um `hoje` que **entra como argumento**, e as pessoas chegam já
 * resolvidas. Quem lê relógio e quem conversa com o cache de membros é a borda.
 */
import { createHash } from 'node:crypto';
import { ErroEsperado } from '../erros.ts';
import type { Pessoa } from '../selos/schema.ts';
import { type Dia, lerExpressaoDeData, paraIso } from '../template/datas.ts';
import type { EspecDeTarefa, Template } from '../template/parse.ts';
import { canonico } from './hash.ts';
import type { Destino } from './destino.ts';

/** O slug que a procedência grava no lugar do nome do template. */
export const TEMPLATE_AVULSO = '(avulso)';

/**
 * Uma tarefa do pedido, na forma em que ela é **dita** — `vence_em` ainda é
 * expressão (`nesta quinta`, `14/11`, `2026-11-20`), e `responsaveis` já são
 * pessoas com id, porque resolver nome contra o cache de membros é banco e o
 * núcleo não o conhece.
 */
export interface TarefaAvulsa {
  readonly nome: string;
  readonly descricao?: string | undefined;
  readonly vence_em?: string | undefined;
  readonly vence_em_dias?: number | undefined;
  readonly responsaveis?: readonly Pessoa[] | undefined;
  readonly subtarefas?: readonly TarefaAvulsa[] | undefined;
}

export interface EspecAvulsa {
  readonly destino: Destino;
  /** O nome da lista. Obrigatório com `space:`/`folder:`; recusado com `list:`. */
  readonly lista?: string | undefined;
  /** O slug do selo já resolvido, quando houver. É o que dá a grade. */
  readonly selo?: string | undefined;
  readonly tarefa: TarefaAvulsa;
  /** O dia de quem pede, para as expressões de data. */
  readonly hoje: Dia;
}

/**
 * Espec → `Template`. O nome da lista é o ponto em que os dois destinos diferem:
 *
 * - com `space:`/`folder:` a lista **vai ser criada**, e sem nome não há o que
 *   criar (é a mesma recusa do `list.name` do YAML);
 * - com `list:<id>` a lista já existe e não é tocada, então `lista` ali seria um
 *   nome que não vai a lugar nenhum — **recusa**, e não ignorar em silêncio. O
 *   `list.name` sintetizado é `list:<id>`: determinístico (entra no `plan_hash`),
 *   nunca enviado ao ClickUp, e é o que aparece no texto.
 */
export function templateDaEspec(espec: EspecAvulsa): Template {
  const naLista = espec.destino.tipo === 'list';
  const nomeDito = espec.lista === undefined ? undefined : semPlaceholders(espec.lista, 'lista').trim();

  if (naLista && nomeDito) {
    throw new ErroEsperado(
      `o destino é list:${espec.destino.id}, que é uma lista que já existe, e \`lista\` ` +
        `('${nomeDito}') pede para criar uma nova.`,
      'Com `list:<id>`, as tarefas entram na lista do destino e `lista` não tem onde ser usada. ' +
        'Para criar uma lista nova, o destino é `space:<id>` ou `folder:<id>`.',
    );
  }
  if (!naLista && !nomeDito) {
    throw new ErroEsperado(
      `o destino é ${espec.destino.tipo}:${espec.destino.id}, então uma lista vai ser criada, e ela precisa de nome.`,
      'Passe `lista` com o nome. Para pôr as tarefas numa lista que já existe, o destino é `list:<id>`.',
    );
  }

  const comSelo = espec.selo !== undefined && espec.selo !== '';

  return {
    kind: 'list',
    list: { name: naLista ? `list:${espec.destino.id}` : (nomeDito as string) },
    // `assign_by_selo` é o que faz o `buildPlan` consultar a grade, e `vars.selo`
    // com `type: selo` é o que faz o `resolverVariaveis` achar o selo pelo nome
    // ou pelo slug. Sem os dois, passar `selo` na chamada não atribuiria ninguém
    // — e o sintoma seria tarefa sem responsável, não erro.
    ...(comSelo ? { assign_by_selo: true, vars: { selo: { type: 'selo' as const } } } : {}),
    tasks: [tarefaDaEspec(espec.tarefa, espec.hoje, [])],
  };
}

/**
 * `{{...}}` é **recusado** no texto de um pedido avulso.
 *
 * Não é purismo: o texto da espec passa pelo `render` do `buildPlan`, e o
 * `variaveisNecessarias` coleta todo `{{nome}}` que ele encontra. Então
 * `nome: 'Revisar {{cliente}}'` morreria lá dentro, com
 * `faltam variáveis para montar o plano: 'cliente': sem valor em nenhuma camada`
 * e um conselho sobre `por_selo`, `vars` do selo e `default` do template —
 * camadas que, num pedido pontual, **não existem**. E `{{selo}}` é pior: ele
 * sequestra o `nomeDaVariavelDeSelo` e a recusa passa a falar de selo não
 * cadastrado. Duas frases erradas sobre conceitos ausentes, para um texto que
 * iria literal para o ClickUp — daí a recusa ser aqui, onde se sabe que o
 * pedido é avulso, e dizer isso.
 */
const semPlaceholders = (texto: string, campo: string, onde?: string): string => {
  if (!texto.includes('{{')) return texto;
  throw new ErroEsperado(
    `\`${campo}\`${onde === undefined ? '' : ` da tarefa '${onde}'`} usa '{{...}}', e um pedido ` +
      'avulso não tem variáveis.',
    'Num pedido pontual não há template, `vars` nem `por_selo` para preencher o placeholder: o ' +
      'texto vai literal para o ClickUp. Escreva o valor direto — `Revisar Acme`, não ' +
      '`Revisar {{cliente}}`. Texto com variável é caso de template, em `templates/*.yaml`.',
  );
};

/**
 * A tarefa, recursivamente. As expressões de data viram `AAAA-MM-DD` **aqui**,
 * e não no `buildPlan`: o plano tem de ser determinístico para o `plan_hash`
 * valer, e uma expressão resolvida na hora de montar o plano daria hash
 * diferente para o mesmo pedido às 23h59 e às 00h01.
 */
function tarefaDaEspec(t: TarefaAvulsa, hoje: Dia, caminho: readonly string[]): EspecDeTarefa {
  const nome = String(t.nome ?? '').trim();
  const onde = [...caminho, nome || '(sem nome)'].join(' → ');
  if (!nome) {
    throw new ErroEsperado(
      `uma tarefa de '${onde}' está sem nome.`,
      'Toda tarefa precisa de `nome` — é o que vai no ClickUp e é o que casa a linha do selo.',
    );
  }

  if (t.vence_em !== undefined && t.vence_em_dias !== undefined) {
    throw new ErroEsperado(
      `a tarefa '${onde}' tem 'vence_em' e 'vence_em_dias' ao mesmo tempo.`,
      'Use um dos dois: `vence_em` é a data, `vence_em_dias` é o deslocamento em dias a partir do ' +
        'vencimento da tarefa mãe.',
    );
  }

  return {
    name: semPlaceholders(nome, 'nome', onde),
    ...(t.descricao === undefined ? {} : { descricao: semPlaceholders(t.descricao, 'descricao', onde) }),
    // A expressão é lida com o `hoje` de quem pede, e guardada como ISO.
    ...(t.vence_em === undefined ? {} : { vence_em: paraIso(lerExpressaoDeData(t.vence_em, hoje)) }),
    ...(t.vence_em_dias === undefined ? {} : { vence_em_dias: t.vence_em_dias }),
    ...(t.responsaveis === undefined ? {} : { responsaveis: t.responsaveis }),
    ...(t.subtarefas === undefined || t.subtarefas.length === 0
      ? {}
      : { subtasks: t.subtarefas.map((sub) => tarefaDaEspec(sub, hoje, [...caminho, nome])) }),
  } as EspecDeTarefa;
}

/**
 * A procedência de uma execução avulsa: o `sha256` da espec **canônica**.
 *
 * É a coisa mais próxima do `sha` do YAML que uma execução sem arquivo pode ter
 * — e reusa o `canonico()` do `plan_hash` de propósito, porque é a mesma
 * pergunta ("este objeto é o mesmo daquele?") respondida do mesmo jeito. Com
 * `JSON.stringify` solto, a ordem das chaves mudaria o sha de dois pedidos
 * idênticos.
 */
export function shaDaEspec(template: Template): string {
  return createHash('sha256').update(canonico(template)).digest('hex');
}
