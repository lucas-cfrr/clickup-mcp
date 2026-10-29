/**
 * Tarefa 1.6: os quatro deltas do §4.4 — e, desde a 4b.1, um quinto para o
 * `space_padrao`, que é o único campo de selo fora da grade que uma ferramenta
 * escreve.
 *
 * **Por que delta e não "atualizar selo".** Um modelo que recebe o objeto inteiro
 * reenvia o que ele *acha* que havia, e a linha que ele não conhecia some sem
 * erro nenhum. Delta não tem esse modo de falha — é a razão pela qual estas
 * quatro funções são pequenas e chatas em vez de uma só, genérica.
 *
 * Três comportamentos que são decisão, não acidente:
 *
 * - **Pedir o que já está lá não é erro**: devolve `mudou: false`, sem commit.
 *   Delta idempotente é o que permite o app `selo_grade` clicar duas vezes.
 * - **Atribuir em linha que não existe RECUSA**, listando as linhas. O casamento
 *   é por "contém" (§4.3): aceitar `Copyx` criaria uma linha que nunca casa com
 *   tarefa nenhuma, e o sintoma apareceria só no plano de alguém.
 * - **Atribuir quem saiu do workspace RECUSA**, com a data em que a pessoa foi
 *   vista por último. O cadastro guarda id, e id morto é atribuição
 *   silenciosamente ignorada pela API (§4.3).
 */
import type { Ambiente } from '../ambiente.ts';
import {
  editarSeloComCommit,
  escreverCelula,
  escreverDestinoDeTemplate,
  escreverSpacePadrao,
  lerSelo,
  noDePessoa,
} from './arquivo.ts';
import type { GitSelos } from './git.ts';
import { ErroEsperado } from '../erros.ts';
import { type CandidatoAMembro, normalizar, resolverUsuarios } from './nomes.ts';
import type { Pessoa } from './schema.ts';

/** O que os deltas precisam saber de um membro do cache. */
export type MembroDoCache = CandidatoAMembro & {
  readonly ausenteDesde?: string | undefined;
  readonly vistoEm?: string | undefined;
};

export interface ResultadoDoDelta {
  readonly mudou: boolean;
  readonly commit: string | undefined;
  /** A mensagem gerada — a mesma do commit, mesmo quando nada mudou. */
  readonly mensagem: string;
  /** O que aconteceu, em uma frase, para a resposta da ferramenta. */
  readonly detalhe: string;
  readonly selo: string;
  readonly linha: string;
}

/**
 * O resultado do delta de space (4b.1). Tem forma própria, e não `linha`
 * vazia: `space_padrao` não é célula da grade, e um campo em branco num registro
 * de delta é o tipo de coisa que alguém lê como "não sei qual linha".
 */
export interface ResultadoDoSpace {
  readonly mudou: boolean;
  readonly commit: string | undefined;
  readonly mensagem: string;
  readonly detalhe: string;
  readonly selo: string;
  readonly spacePadrao: string;
}

/**
 * O resultado do delta de destino. Tem `template` onde o de space não tem nada:
 * o padrão é por selo × template, e um registro que dissesse só "o destino do
 * selo mudou" não deixaria ninguém saber **qual** template mudou de lugar.
 */
export interface ResultadoDoDestino {
  readonly mudou: boolean;
  readonly commit: string | undefined;
  readonly mensagem: string;
  readonly detalhe: string;
  readonly selo: string;
  readonly template: string;
  readonly destino: string;
}

interface Comum {
  /** Onde o cadastro mora, resolvido na borda (▲1) — nunca opcional. */
  readonly ambiente: Ambiente;
  readonly selo: string;
  readonly linha: string;
  readonly git: GitSelos;
}

/** Acha a linha da grade **sem diferenciar acento e maiúscula**, como o selo. */
function acharLinha(
  grade: Readonly<Record<string, readonly Pessoa[]>>,
  procurada: string,
): string | undefined {
  const alvo = normalizar(procurada);
  return Object.keys(grade).find((l) => normalizar(l) === alvo);
}

function exigirLinha(
  grade: Readonly<Record<string, readonly Pessoa[]>>,
  procurada: string,
  selo: string,
): string {
  const achada = acharLinha(grade, procurada);
  if (achada === undefined) {
    throw new ErroEsperado(
      `o selo '${selo}' não tem a linha '${procurada}'.`,
      `As linhas são: ${Object.keys(grade).join(', ')}. Para criar uma, use ` +
        '`adicionar_tarefa_ao_selo` — o casamento com o nome da tarefa é por "contém", então uma ' +
        'linha errada nunca casaria com nada.',
    );
  }
  return achada;
}

export function adicionarTarefaAoSelo(opcoes: Comum): ResultadoDoDelta {
  const { slug, selo } = lerSelo(opcoes.ambiente, opcoes.selo);
  const existente = acharLinha(selo.grade, opcoes.linha);
  const mensagem = `selo(${slug}): + linha ${opcoes.linha}`;

  if (existente !== undefined) {
    return {
      mudou: false,
      commit: undefined,
      mensagem,
      detalhe: `a linha '${existente}' já existe no selo '${slug}' e nada foi mudado.`,
      selo: slug,
      linha: existente,
    };
  }

  const r = aplicar(opcoes, mensagem, (documento) => {
    // Nasce vazia: linha sem ninguém FICA (§4.3), e quem atribui é outro delta.
    escreverCelula(documento, slug, opcoes.linha, []);
    return true;
  });

  return {
    ...r,
    mensagem,
    detalhe: `a linha '${opcoes.linha}' nasceu vazia no selo '${slug}'.`,
    selo: slug,
    linha: opcoes.linha,
  };
}

export function removerTarefaDoSelo(opcoes: Comum): ResultadoDoDelta {
  const { slug, selo } = lerSelo(opcoes.ambiente, opcoes.selo);
  const existente = acharLinha(selo.grade, opcoes.linha);

  if (existente === undefined) {
    return {
      mudou: false,
      commit: undefined,
      mensagem: `selo(${slug}): - linha ${opcoes.linha}`,
      detalhe:
        `o selo '${slug}' não tem a linha '${opcoes.linha}', então não havia o que remover. ` +
        `As linhas são: ${Object.keys(selo.grade).join(', ')}.`,
      selo: slug,
      linha: opcoes.linha,
    };
  }

  const pessoas = selo.grade[existente] ?? [];
  // Quantas pessoas saem com a linha vai na mensagem: o git guarda o histórico,
  // mas é na mensagem que alguém lê o que a remoção levou.
  const comPessoas = pessoas.length > 0 ? ` (${pessoas.length} pessoa(s) saíram com ela)` : '';
  const mensagem = `selo(${slug}): - linha ${existente}${comPessoas}`;

  const r = aplicar(opcoes, mensagem, (documento) => {
    documento.deleteIn([slug, 'grade', existente]);
    return true;
  });

  return {
    ...r,
    mensagem,
    detalhe: `a linha '${existente}' saiu do selo '${slug}'${comPessoas}.`,
    selo: slug,
    linha: existente,
  };
}

export function atribuirPessoa(
  opcoes: Comum & { readonly pessoa: string; readonly membros: readonly MembroDoCache[] },
): ResultadoDoDelta {
  const { slug, selo } = lerSelo(opcoes.ambiente, opcoes.selo);
  const linha = exigirLinha(selo.grade, opcoes.linha, slug);
  const membro = resolverPessoa(opcoes.pessoa, opcoes.membros);

  const atuais = selo.grade[linha] ?? [];

  // Quem atribuiu por id não digitou rótulo nenhum: guardar `'101321611'` como
  // `rotulo` seria inventar um texto de origem que não existe, e a projeção
  // `id → rotulo` do ▲1 passaria a devolver um número para a paridade.
  const texto = opcoes.pessoa.trim();
  const porId = /^\d+$/.test(texto);
  const comoChamar = porId ? membro.username : texto;
  const mensagem = `selo(${slug}): + ${comoChamar} em ${linha}`;

  const ja = atuais.find((p) => p.id === membro.id);
  if (ja !== undefined) {
    return {
      mudou: false,
      commit: undefined,
      mensagem,
      detalhe: `${ja.nome} (id ${ja.id}) já está em ${linha} do selo '${slug}' e nada foi mudado.`,
      selo: slug,
      linha,
    };
  }

  const nova: Pessoa =
    porId || membro.username === texto
      ? { id: membro.id, nome: membro.username }
      : { id: membro.id, nome: membro.username, rotulo: texto };

  const r = aplicar(opcoes, mensagem, (documento) => {
    if (atuais.length === 0) escreverCelula(documento, slug, linha, [nova]);
    // `addIn` acrescenta UM item e preserva os outros — inclusive comentário
    // pendurado numa pessoa específica, que reescrever a célula perderia.
    else documento.addIn([slug, 'grade', linha], noDePessoa(documento, nova));
    return true;
  });

  return {
    ...r,
    mensagem,
    detalhe:
      `${membro.username} (id ${membro.id}) entrou em ${linha} do selo '${slug}'` +
      (nova.rotulo ? `, com o rótulo '${nova.rotulo}'.` : '.'),
    selo: slug,
    linha,
  };
}

export function desatribuirPessoa(
  opcoes: Comum & { readonly pessoa: string; readonly membros: readonly MembroDoCache[] },
): ResultadoDoDelta {
  const { slug, selo } = lerSelo(opcoes.ambiente, opcoes.selo);
  const linha = exigirLinha(selo.grade, opcoes.linha, slug);
  const atuais = selo.grade[linha] ?? [];
  const mensagem = `selo(${slug}): - ${opcoes.pessoa.trim()} de ${linha}`;

  // Sair da célula NÃO exige que a pessoa ainda esteja no workspace: tirar quem
  // saiu da empresa é justamente o caso mais comum, e exigir resolução pelo
  // cache travaria a correção que `conferir_selos` manda fazer.
  const indice = acharNaCelula(atuais, opcoes.pessoa, opcoes.membros);
  if (indice === -1) {
    return {
      mudou: false,
      commit: undefined,
      mensagem,
      detalhe:
        `não há '${opcoes.pessoa}' em ${linha} do selo '${slug}'. Quem está lá: ` +
        `${atuais.length > 0 ? atuais.map((p) => `${p.nome} (id ${p.id})`).join(', ') : '(ninguém)'}.`,
      selo: slug,
      linha,
    };
  }

  const saindo = atuais[indice] as Pessoa;
  const r = aplicar(opcoes, mensagem, (documento) => {
    if (atuais.length === 1) escreverCelula(documento, slug, linha, []);
    else documento.deleteIn([slug, 'grade', linha, indice]);
    return true;
  });

  return {
    ...r,
    mensagem,
    detalhe: `${saindo.nome} (id ${saindo.id}) saiu de ${linha} do selo '${slug}'.`,
    selo: slug,
    linha,
  };
}

/**
 * O quinto delta, da 4b.1: o `space_padrao` de um selo.
 *
 * Ele existe para que os quatro ids de space entrem no cadastro **pela
 * maquinaria que já existe** — recusa arquivo sujo, valida o resultado e termina
 * em um commit legível (`selo(logos): space_padrao <id>`) — e não por
 * edição à mão, que é o caminho em que ninguém sabe depois quem pôs aquele número
 * nem contra o que ele foi conferido.
 *
 * É pequeno e chato pelo mesmo motivo dos outros quatro: um `atualizar_selo`
 * genérico apagaria em silêncio o que quem chama não sabia que existia.
 *
 * **Não confere o id contra a API.** Quem faz isso é `arvore`, que é de onde o id
 * se copia, e a conferência aqui custaria uma requisição para cada delta — além
 * de pôr o núcleo a falar com a rede, que é o que a fronteira do `check:core`
 * impede. O que existe é a recusa de forma: o schema só aceita dígitos.
 */
export function definirSpaceDoSelo(opcoes: {
  readonly ambiente: Ambiente;
  readonly selo: string;
  readonly space: string;
  readonly git: GitSelos;
}): ResultadoDoSpace {
  const { slug, selo } = lerSelo(opcoes.ambiente, opcoes.selo);
  const novo = opcoes.space.trim();

  if (!/^\d+$/.test(novo)) {
    throw new ErroEsperado(
      `'${opcoes.space}' não é um id de space do ClickUp.`,
      'O id é só dígitos. Ele sai do `arvore` sem argumento, na forma `space:<id>` — copie a parte ' +
        'depois dos dois-pontos.',
    );
  }

  const mensagem = `selo(${slug}): space_padrao ${novo}`;
  if (selo.space_padrao === novo) {
    return {
      mudou: false,
      commit: undefined,
      mensagem,
      detalhe: `o selo '${slug}' já aponta para o space ${novo} e nada foi mudado.`,
      selo: slug,
      spacePadrao: novo,
    };
  }

  const anterior = selo.space_padrao;
  const r = editarSeloComCommit({
    ambiente: opcoes.ambiente,
    git: opcoes.git,
    mensagem,
    mutacao: (documento) => {
      escreverSpacePadrao(documento, slug, novo);
      return true;
    },
  });

  return {
    ...r,
    mensagem,
    detalhe:
      anterior === undefined
        ? `o selo '${slug}' passou a ter o space ${novo} como padrão.`
        : `o space padrão do selo '${slug}' foi de ${anterior} para ${novo}.`,
    selo: slug,
    spacePadrao: novo,
  };
}

/**
 * O sexto delta: o **local padrão de criação** de um template num selo.
 *
 * Existe pelo mesmo motivo do quinto: o padrão vale para a equipe inteira, então
 * ele é dado de cadastro, em git — e dado de cadastro entra pela maquinaria que
 * recusa arquivo sujo, valida o resultado e termina em um commit legível
 * (`selo(logos): destino de posts-instagram folder:901802…`), não por edição à
 * mão, que é o caminho em que ninguém sabe depois quem pôs aquele id nem contra
 * o que ele foi conferido.
 *
 * Escreve **um** par template → destino por chamada, e é idempotente. O slug do
 * template **não** é conferido contra `templates/` aqui: o núcleo do cadastro não
 * lê o diretório de templates (seria o cadastro passando a depender da outra
 * metade do produto). Quem recusa slug desconhecido é a ferramenta, na borda, que
 * já tem `lerTemplate` à mão; quem avisa que um slug sumiu depois é
 * `conferir_selos`.
 *
 * Não confere o id contra a API, pelo mesmo motivo do `definir_space_do_selo`: a
 * conferência é do `arvore`, e o núcleo não fala com a rede (`check:core`).
 */
export function definirDestinoDoTemplate(opcoes: {
  readonly ambiente: Ambiente;
  readonly selo: string;
  readonly template: string;
  readonly destino: string;
  readonly git: GitSelos;
}): ResultadoDoDestino {
  const { slug, selo } = lerSelo(opcoes.ambiente, opcoes.selo);
  const template = opcoes.template.trim();
  const novo = opcoes.destino.trim();

  if (template.length === 0) {
    throw new ErroEsperado(
      'o template do destino está vazio.',
      'Passe o slug do arquivo em `templates/` — `listar_templates` mostra os que existem.',
    );
  }

  // O destino que entra no YAML é o que vai ser usado sem ninguém revisar de
  // novo, então forma errada tem de morrer na escrita, não no uso.
  //
  // E aqui são **dois** tipos, não os três do `parsearDestino`: `list:<id>`
  // (fase 4c) é o destino de uma tarefa avulsa, que vai numa lista que já
  // existe. O destino cadastrado de um template é onde a lista **nasce**, e um
  // template aplicado numa lista existente não tem o que criar.
  if (!/^(space|folder):\d+$/.test(novo)) {
    throw new ErroEsperado(
      `'${opcoes.destino}' não tem a forma space:<id> ou folder:<id>, com o id só em dígitos.`,
      'Rode `arvore` para ver os ids do workspace: ele já mostra cada um na forma que vai aqui. ' +
        'O destino de um template costuma ser `folder:<id>` — é dentro da pasta que a lista nasce.',
    );
  }

  // A chave é procurada sem acento e sem maiúscula, como todo nome deste
  // cadastro: senão `Posts-Instagram` viraria uma segunda chave para o mesmo
  // template, e qual das duas valeria passaria a depender da ordem do arquivo.
  const alvo = normalizar(template);
  const existente = Object.keys(selo.destinos ?? {}).find((chave) => normalizar(chave) === alvo);
  const chave = existente ?? template;
  const anterior = existente === undefined ? undefined : selo.destinos?.[existente];

  const mensagem = `selo(${slug}): destino de ${chave} ${novo}`;
  if (anterior === novo) {
    return {
      mudou: false,
      commit: undefined,
      mensagem,
      detalhe: `o template '${chave}' do selo '${slug}' já nasce em ${novo} e nada foi mudado.`,
      selo: slug,
      template: chave,
      destino: novo,
    };
  }

  const r = editarSeloComCommit({
    ambiente: opcoes.ambiente,
    git: opcoes.git,
    mensagem,
    mutacao: (documento) => {
      escreverDestinoDeTemplate(documento, slug, chave, novo);
      return true;
    },
  });

  return {
    ...r,
    mensagem,
    detalhe:
      anterior === undefined
        ? `o template '${chave}' do selo '${slug}' passou a nascer em ${novo}.`
        : `o destino de '${chave}' no selo '${slug}' foi de ${anterior} para ${novo}.`,
    selo: slug,
    template: chave,
    destino: novo,
  };
}

/** Por id (só dígitos) ou por nome, com a ambiguidade falhando **na hora** (§4.2). */
function resolverPessoa(pessoa: string, membros: readonly MembroDoCache[]): MembroDoCache {
  const texto = pessoa.trim();
  if (/^\d+$/.test(texto)) {
    const id = Number(texto);
    const achado = membros.find((m) => m.id === id);
    if (achado === undefined) {
      throw new ErroEsperado(
        `o id ${id} não está no cache de membros.`,
        'Rode `membros` com `atualizar: true` e tente de novo. Se o id continuar ausente, a pessoa ' +
          'não está mais no workspace.',
      );
    }
    return exigirPresente(achado);
  }

  const resolvidos = resolverUsuarios(membros, [texto]);
  return exigirPresente((resolvidos[0] as { membro: MembroDoCache }).membro);
}

function exigirPresente(membro: MembroDoCache): MembroDoCache {
  if (membro.ausenteDesde !== undefined) {
    const dia = membro.vistoEm?.slice(0, 10) ?? membro.ausenteDesde.slice(0, 10);
    throw new ErroEsperado(
      `${membro.username} (id ${membro.id}) não está mais no workspace — visto por último em ${dia}.`,
      'Atribuir um id que saiu dá tarefa sem responsável: a API do ClickUp ignora a atribuição em ' +
        'silêncio. Use `conferir_selos` para ver a deriva do cadastro inteiro.',
    );
  }
  return membro;
}

/**
 * Acha a pessoa dentro da célula: por id, pelo `nome` ou pelo `rotulo` guardado,
 * e só então pelo cache. É o que faz `desatribuir_pessoa` funcionar com o texto
 * que a pessoa vê no arquivo, que às vezes é o rótulo e não o nome de hoje.
 */
function acharNaCelula(atuais: readonly Pessoa[], pessoa: string, membros: readonly MembroDoCache[]): number {
  const texto = pessoa.trim();
  if (/^\d+$/.test(texto)) return atuais.findIndex((p) => p.id === Number(texto));

  const alvo = normalizar(texto);
  const direto = atuais.findIndex(
    (p) => normalizar(p.nome) === alvo || (p.rotulo !== undefined && normalizar(p.rotulo) === alvo),
  );
  if (direto !== -1) return direto;

  const membro = membros.find((m) => normalizar(m.username) === alvo);
  return membro ? atuais.findIndex((p) => p.id === membro.id) : -1;
}

function aplicar(
  opcoes: Comum,
  mensagem: string,
  mutacao: Parameters<typeof editarSeloComCommit>[0]['mutacao'],
): { mudou: boolean; commit: string | undefined } {
  return editarSeloComCommit({ ambiente: opcoes.ambiente, git: opcoes.git, mensagem, mutacao });
}
