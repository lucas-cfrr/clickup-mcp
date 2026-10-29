/**
 * Tarefa 3b.2: criar de verdade. A **primeira** função deste projeto que escreve
 * no ClickUp.
 *
 * A ordem não é estética, é a do `apply_plan` do Python, e cada passo tem razão:
 *
 * 1. **A lista.** Sem id de lista não há onde pôr nada.
 * 2. **Os status, num `PUT` só, ANTES das tarefas.** É o que faz cada tarefa
 *    nascer no primeiro status `open` do template — depois das tarefas, elas
 *    nasceriam no status herdado e alguém teria de mover 124 à mão. E é um `PUT`
 *    com `override_statuses`, não um por status: 1 requisição em vez de 7 (§8.10).
 * 3. **Os campos**, reusando por **nome normalizado** o que a lista já vê
 *    (herdado de folder/space/workspace). Criar um "Link de Entrega" ao lado do
 *    que já existe é o jeito de ter dois campos com o mesmo nome e metade das
 *    tarefas preenchendo o errado.
 * 4. **As tarefas, nível a nível.** Subtarefa só existe depois do id do pai, e
 *    **acima de ~3 requisições em voo a concorrência não acrescenta nada** (§8.3):
 *    o teto é por minuto, não por conexão. O semáforo é `min(trabalhadores,
 *    fichas)` por isso — mais trabalhadores só enfileiram esperando ficha.
 *
 * E a regra que decide o comportamento em falha (§8.8): **`POST` de criação não
 * repete**. Rede caída ou 5xx num `POST` vira item `incerto`, e a retomada
 * reconcilia com **uma** leitura da lista antes de decidir criar. Uma requisição
 * a mais no caso incerto, em troca de nunca duplicar.
 */
import { ErroDoClickUp, type ClienteClickUp } from './clickup/client.ts';
import { ErroEsperado } from './erros.ts';
import {
  NO_DA_CONFERENCIA_DE_CAMPOS,
  NO_DA_LISTA,
  NO_DOS_STATUSES,
  noDaTarefa,
  noDoCampo,
  noDoChecklist,
  noDoItem,
} from './plano/node_id.ts';
import type { Destino } from './plano/destino.ts';
import type { EstadoDoItem, Registro } from './registro.ts';
import { normalizar } from './selos/nomes.ts';
import type { Plano, TarefaDoPlano } from './template/plano.ts';
import type { Valor } from './template/placeholders.ts';

/** Acima disto a concorrência não compra throughput (§8.3). */
export const TRABALHADORES_PADRAO = 3;

export interface ResultadoDaAplicacao {
  readonly listaId: string | undefined;
  readonly criados: number;
  readonly erros: number;
  readonly incertos: number;
  readonly requisicoes: number;
  readonly status: 'concluida' | 'parcial' | 'falhou';
  readonly problemas: readonly string[];
}

export interface Progresso {
  (dados: { readonly nodeId: string; readonly rotulo: string; readonly estado: EstadoDoItem }): void;
}

export async function aplicarPlano(opcoes: {
  readonly cliente: ClienteClickUp;
  readonly plano: Plano;
  readonly destino: Destino;
  readonly registro: Registro;
  readonly trabalhadores?: number;
  /** Fichas disponíveis agora, para o semáforo. Ausente = só `trabalhadores`. */
  readonly fichas?: () => number;
  readonly progresso?: Progresso;
}): Promise<ResultadoDaAplicacao> {
  const { cliente, plano, destino, registro } = opcoes;
  const problemas: string[] = [];
  let criados = 0;
  let erros = 0;
  let incertos = 0;
  const antesDeTudo = cliente.requisicoes();

  const contar = (estado: EstadoDoItem): void => {
    if (estado === 'ok') criados += 1;
    else if (estado === 'erro') erros += 1;
    else incertos += 1;
  };

  /**
   * O id que o ClickUp devolveu — e **ele não vem sempre na mesma chave**: a
   * lista e a tarefa respondem `{id}`, o checklist responde
   * `{checklist: {id}}` e o campo responde `{field: {id}}`. O `cucli` já fazia
   * `data.get("field", data)` por isso.
   *
   * Isto foi **defeito antes de ser comentário**: com o cliente falso devolvendo
   * `{id}` para tudo, os testes passavam, e a integração real criou o checklist
   * e pulou os dois itens dele em silêncio. É exatamente o que a tarefa 3b.8
   * existe para pegar.
   */
  function idDaResposta(r: unknown): string | undefined {
    if (r === null || typeof r !== 'object') return undefined;
    const d = r as { id?: unknown; checklist?: { id?: unknown }; field?: { id?: unknown } };
    const bruto = d.id ?? d.checklist?.id ?? d.field?.id;
    return bruto === undefined || bruto === null ? undefined : String(bruto);
  }

  /** Uma escrita: mede, grava no registro e devolve o id criado. */
  async function escrever<T extends { id?: unknown }>(dados: {
    nodeId: string;
    rotulo: string;
    verbo: 'POST' | 'PUT';
    caminho: string;
    corpo: unknown;
  }): Promise<{ id: string | undefined; estado: EstadoDoItem }> {
    const comecou = Date.now();
    try {
      const r =
        dados.verbo === 'POST'
          ? await cliente.post<T>(dados.caminho, dados.corpo)
          : await cliente.put<T>(dados.caminho, dados.corpo);
      const id = idDaResposta(r);
      registro.item({
        nodeId: dados.nodeId,
        verbo: dados.verbo,
        caminho: dados.caminho,
        corpoResumo: dados.rotulo,
        http: 200,
        estado: 'ok',
        duracaoMs: Date.now() - comecou,
        ...(id === undefined ? {} : { clickupId: id }),
      });
      contar('ok');
      opcoes.progresso?.({ nodeId: dados.nodeId, rotulo: dados.rotulo, estado: 'ok' });
      return { id, estado: 'ok' };
    } catch (erro) {
      // `incerto` só para escrita que PODE ter acontecido: rede ou 5xx. Um 4xx é
      // recusa, e repetir um 4xx não cria nada além de ruído.
      const doClickUp = erro instanceof ErroDoClickUp;
      const estado: EstadoDoItem = doClickUp && erro.incerto && dados.verbo === 'POST' ? 'incerto' : 'erro';
      const frase = erro instanceof Error ? erro.message : String(erro);

      registro.item({
        nodeId: dados.nodeId,
        verbo: dados.verbo,
        caminho: dados.caminho,
        corpoResumo: dados.rotulo,
        estado,
        erro: frase,
        duracaoMs: Date.now() - comecou,
        ...(doClickUp && erro.status !== undefined ? { http: erro.status } : {}),
      });
      contar(estado);
      problemas.push(`${dados.rotulo}: ${frase}`);
      opcoes.progresso?.({ nodeId: dados.nodeId, rotulo: dados.rotulo, estado });
      return { id: undefined, estado };
    }
  }

  registro.marcarAplicando();

  // 1 — a lista. Com destino `list:<id>` ela **já existe** (fase 4c): não há o
  // que criar, e o id vem do destino. É o caso da tarefa avulsa, que vai numa
  // lista do ClickUp que alguém já mantém.
  const naLista = destino.tipo === 'list';
  const caminhoDaLista = `/${destino.tipo}/${destino.id}/list`;
  const jaCriada = registro.idJaCriado(NO_DA_LISTA);
  const lista = naLista
    ? { id: destino.id, estado: 'ok' as EstadoDoItem }
    : jaCriada === undefined
      ? await escrever<{ id?: unknown }>({
          nodeId: NO_DA_LISTA,
          rotulo: String(plano.list['name']),
          verbo: 'POST',
          caminho: caminhoDaLista,
          corpo: plano.list,
        })
      : { id: jaCriada, estado: 'ok' as EstadoDoItem };

  if (lista.id === undefined) {
    // Sem lista não há onde criar nada: parar aqui é o certo, e o registro já
    // guarda o motivo.
    registro.contarRequisicoes(cliente.requisicoes() - antesDeTudo);
    const status = 'falhou' as const;
    registro.finalizar(status);
    return {
      listaId: undefined,
      criados,
      erros,
      incertos,
      requisicoes: cliente.requisicoes() - antesDeTudo,
      status,
      problemas,
    };
  }

  const listaId = lista.id;

  // 2 — os status, antes das tarefas. Também **sai** quando a lista já existe:
  // status é atributo da lista, e sobrescrever os de uma lista que outra pessoa
  // mantém é mexer no trabalho dela a partir de um pedido pontual.
  if (
    !naLista &&
    plano.statuses &&
    plano.statuses.length > 0 &&
    registro.idJaCriado(NO_DOS_STATUSES) === undefined
  ) {
    await escrever({
      nodeId: NO_DOS_STATUSES,
      rotulo: `status: ${plano.statuses.map((s) => (s as Record<string, Valor>)['name']).join(', ')}`,
      verbo: 'PUT',
      caminho: `/list/${listaId}`,
      corpo: {
        override_statuses: true,
        statuses: plano.statuses.map((s, i) => {
          const d = s as Record<string, Valor>;
          return { status: d['name'], type: d['type'], color: d['color'] ?? null, orderindex: i };
        }),
      },
    });
  }

  // 3 — os campos. **E aqui NÃO há `!naLista`**, ao contrário do passo 2, e a
  // diferença é de natureza e não de esquecimento: o `PUT` de status leva
  // `override_statuses: true` e **substitui** os status que a lista tem — numa
  // lista alheia, apaga trabalho. `garantirCampos` é **aditivo e reusa por nome
  // normalizado** o que a lista já vê: num avulso ele não cria nada (a espec da
  // 4c nunca emite `custom_fields`), e num template aplicado numa lista
  // existente ele acrescenta o que o template pede e deixa o resto intacto, que
  // é o que quem escolheu aquele template quis. Por isso o custo também continua
  // contando os campos quando a lista já existe.
  if (plano.custom_fields && plano.custom_fields.length > 0) {
    await garantirCampos({ cliente, listaId, campos: plano.custom_fields, registro, escrever, problemas });
  }

  // 4 — as tarefas, nível a nível.
  const limite = Math.max(
    1,
    Math.min(
      opcoes.trabalhadores ?? TRABALHADORES_PADRAO,
      opcoes.fichas ? Math.max(1, opcoes.fichas()) : Infinity,
    ),
  );

  let nivel: { tarefa: TarefaDoPlano; caminho: number[]; paiId: string | undefined }[] = plano.tasks.map(
    (tarefa, i) => ({ tarefa, caminho: [i], paiId: undefined }),
  );

  while (nivel.length > 0) {
    const proximo: { tarefa: TarefaDoPlano; caminho: number[]; paiId: string | undefined }[] = [];

    const resultados = await emLotes(nivel, limite, async ({ tarefa, caminho, paiId }) => {
      const no = noDaTarefa(caminho);
      const nome = String(tarefa.corpo['name']);

      // O pai falhou: a subtarefa não tem onde nascer. Fica registrada como erro
      // para a retomada saber que ela ainda não existe.
      if (caminho.length > 1 && paiId === undefined) {
        registro.item({
          nodeId: no,
          verbo: 'POST',
          caminho: `/list/${listaId}/task`,
          corpoResumo: nome,
          estado: 'erro',
          erro: 'a tarefa mãe não foi criada',
        });
        contar('erro');
        return { no, id: undefined, tarefa, caminho };
      }

      const jaTem = registro.idJaCriado(no);
      if (jaTem !== undefined) return { no, id: jaTem, tarefa, caminho };

      const corpo: Record<string, Valor> = { ...tarefa.corpo };
      if (tarefa.assignees.length > 0) corpo['assignees'] = [...tarefa.assignees];
      if (paiId !== undefined) corpo['parent'] = paiId;

      const r = await escrever<{ id?: unknown }>({
        nodeId: no,
        rotulo: nome,
        verbo: 'POST',
        caminho: `/list/${listaId}/task`,
        corpo,
      });
      return { no, id: r.id, tarefa, caminho };
    });

    for (const { no, id, tarefa, caminho } of resultados) {
      if (id !== undefined) {
        await criarChecklists({
          cliente: opcoes.cliente,
          tarefa,
          noDaTarefaPai: no,
          tarefaId: id,
          registro,
          escrever,
        });
      }
      tarefa.subtasks.forEach((sub, i) => proximo.push({ tarefa: sub, caminho: [...caminho, i], paiId: id }));
    }

    nivel = proximo;
  }

  const requisicoes = cliente.requisicoes() - antesDeTudo;
  registro.contarRequisicoes(requisicoes);

  const status = erros + incertos === 0 ? 'concluida' : criados > 0 ? 'parcial' : 'falhou';
  registro.finalizar(status);

  return { listaId, criados, erros, incertos, requisicoes, status, problemas };
}

type Escritor = (dados: {
  nodeId: string;
  rotulo: string;
  verbo: 'POST' | 'PUT';
  caminho: string;
  corpo: unknown;
}) => Promise<{ id: string | undefined; estado: EstadoDoItem }>;

/**
 * Porte do `_ensure_fields`: reusa campo já visível na lista com o **mesmo nome
 * normalizado e o mesmo tipo**, e cria os que faltam.
 *
 * Duas recusas herdadas, as duas porque a API **não edita opções de campo**:
 * tipo diferente e rótulo faltando são erro, não remendo. Remendar aqui criaria
 * um segundo campo com o mesmo nome, e metade das tarefas preencheria o errado.
 */
async function garantirCampos(opcoes: {
  cliente: ClienteClickUp;
  listaId: string;
  campos: readonly Valor[];
  registro: Registro;
  escrever: Escritor;
  problemas: string[];
}): Promise<void> {
  interface CampoExistente {
    id?: unknown;
    name?: unknown;
    type?: unknown;
    type_config?: { options?: readonly { label?: unknown; name?: unknown }[] };
  }

  let existentes = new Map<string, CampoExistente>();
  // A leitura em si é refeita na retomada (precisamos saber o que existe AGORA),
  // mas o item do registro é gravado uma vez só: ele é a contagem de escritas.
  const jaConferiu = opcoes.registro.jaFeito(NO_DA_CONFERENCIA_DE_CAMPOS);
  try {
    const r = await opcoes.cliente.get<{ fields?: readonly CampoExistente[] }>(
      `/list/${opcoes.listaId}/field`,
    );
    existentes = new Map((r.fields ?? []).map((f) => [normalizar(String(f.name ?? '')), f] as const));
    if (!jaConferiu) {
      opcoes.registro.item({
        nodeId: NO_DA_CONFERENCIA_DE_CAMPOS,
        verbo: 'PUT',
        caminho: `/list/${opcoes.listaId}/field`,
        corpoResumo: `${existentes.size} campo(s) já visíveis na lista`,
        http: 200,
        estado: 'ok',
      });
    }
  } catch (erro) {
    // Sem a conferência, criar seria arriscar duplicata: é melhor falhar o passo
    // dos campos e seguir com as tarefas do que criar campo repetido.
    const frase = erro instanceof Error ? erro.message : String(erro);
    opcoes.registro.item({
      nodeId: NO_DA_CONFERENCIA_DE_CAMPOS,
      verbo: 'PUT',
      caminho: `/list/${opcoes.listaId}/field`,
      estado: 'erro',
      erro: frase,
    });
    opcoes.problemas.push(`conferência de campos: ${frase}`);
    return;
  }

  for (const [i, bruto] of opcoes.campos.entries()) {
    const campo = bruto as Record<string, Valor>;
    const nome = String(campo['name']);
    const tipo = String(campo['type']);
    const existente = existentes.get(normalizar(nome));

    // Já criado por esta execução? A retomada não recria: sem esta consulta, um
    // segundo `aplicar` criaria um campo homônimo ao lado do que ele mesmo fez,
    // e metade das tarefas preencheria o errado. Foi defeito antes de ser guarda.
    if (opcoes.registro.idJaCriado(noDoCampo(i)) !== undefined) continue;

    if (existente === undefined) {
      const opcoesDoCampo = campo['options'] as readonly Record<string, Valor>[] | undefined;
      await opcoes.escrever({
        nodeId: noDoCampo(i),
        rotulo: `campo ${nome} (${tipo})`,
        verbo: 'POST',
        caminho: `/list/${opcoes.listaId}/field`,
        corpo: {
          name: nome,
          type: tipo,
          ...(opcoesDoCampo === undefined
            ? {}
            : {
                type_config: {
                  options: opcoesDoCampo.map((o, j) => ({
                    label: o['label'],
                    color: o['color'] ?? null,
                    orderindex: j,
                  })),
                },
              }),
        },
      });
      continue;
    }

    if (String(existente.type ?? '') !== tipo) {
      throw new ErroEsperado(
        `o campo '${nome}' já existe na lista como ${String(existente.type)}, e o template espera ${tipo}.`,
        'A API do ClickUp não troca o tipo de um campo. Renomeie um dos dois no ClickUp e rode de novo.',
      );
    }

    const temOsRotulos = new Set(
      (existente.type_config?.options ?? []).map((o) => normalizar(String(o.label ?? o.name ?? ''))),
    );
    const faltando = ((campo['options'] as readonly Record<string, Valor>[] | undefined) ?? [])
      .map((o) => String(o['label']))
      .filter((l) => !temOsRotulos.has(normalizar(l)));

    if (faltando.length > 0) {
      throw new ErroEsperado(
        `o campo '${nome}' existe na lista sem os rótulos: ${faltando.join(', ')}.`,
        'A API não edita opções de campo existente. Adicione-os no ClickUp e rode de novo.',
      );
    }
  }
}

async function criarChecklists(opcoes: {
  cliente: ClienteClickUp;
  tarefa: TarefaDoPlano;
  noDaTarefaPai: string;
  tarefaId: string;
  registro: Registro;
  escrever: Escritor;
}): Promise<void> {
  for (const [i, bruto] of opcoes.tarefa.checklists.entries()) {
    const dados = bruto as { name?: unknown; items?: readonly unknown[] };
    const noC = noDoChecklist(opcoes.noDaTarefaPai, i);
    const nome = String(dados.name ?? `checklist ${i}`);

    const jaTem = opcoes.registro.idJaCriado(noC);
    const checklist =
      jaTem === undefined
        ? await opcoes.escrever({
            nodeId: noC,
            rotulo: `checklist ${nome}`,
            verbo: 'POST',
            caminho: `/task/${opcoes.tarefaId}/checklist`,
            corpo: { name: nome },
          })
        : { id: jaTem, estado: 'ok' as EstadoDoItem };

    if (checklist.id === undefined) {
      // Sem o id do checklist não há onde pôr os itens. Antes isto era um
      // `continue` silencioso, e a execução terminava "concluída" com dois itens
      // faltando — falha que não aparece é pior que falha que aparece.
      opcoes.registro.item({
        nodeId: noC,
        verbo: 'POST',
        caminho: `/task/${opcoes.tarefaId}/checklist`,
        corpoResumo: `checklist ${nome}`,
        estado: 'erro',
        erro: 'a resposta do ClickUp não trouxe o id do checklist; os itens dele não foram criados',
      });
      continue;
    }

    for (const [j, item] of (dados.items ?? []).entries()) {
      const noI = noDoItem(noC, j);
      if (opcoes.registro.idJaCriado(noI) !== undefined) continue;
      await opcoes.escrever({
        nodeId: noI,
        rotulo: `item ${String(item)}`,
        verbo: 'POST',
        caminho: `/checklist/${checklist.id}/checklist_item`,
        corpo: {
          name: String(
            typeof item === 'object' && item !== null ? ((item as { name?: unknown }).name ?? item) : item,
          ),
        },
      });
    }
  }
}

/**
 * `Promise.all` por lote, com o tamanho do lote sendo o semáforo. Mantém a ordem
 * de entrada na saída, que é o que o registro e o log precisam.
 */
async function emLotes<T, R>(itens: readonly T[], limite: number, f: (item: T) => Promise<R>): Promise<R[]> {
  const saida: R[] = [];
  for (let i = 0; i < itens.length; i += limite) {
    saida.push(...(await Promise.all(itens.slice(i, i + limite).map(f))));
  }
  return saida;
}
