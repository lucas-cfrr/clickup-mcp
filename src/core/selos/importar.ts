/**
 * Tarefa 1.5, segunda metade: o `equipes.csv` virando grade, **uma vez**.
 *
 * Três decisões que o escopo pede e que não se vê no código:
 *
 * 1. **Os nomes são resolvidos todos de uma vez**, antes de escrever qualquer
 *    coisa: a falha agregada é o ponto do §4.2, porque isto roda sobre 30 células
 *    e um erro por rodada é o que faz cadastro de cinco minutos levar uma hora.
 * 2. **Guarda `rotulo`** (▲1): `Emily` e `Emily Lima` são dois textos do CSV que
 *    apontam para a MESMA pessoa, e sem o rótulo de origem a projeção `id → nome`
 *    não reproduz o `assignee_names` do golden.
 * 3. **Uma pessoa por linha no YAML**, em mapa `{...}` compacto dentro de
 *    sequência em bloco. É o §4.1 pedindo diff legível: tirar o Kevin do Copy do
 *    Logos tem de ser **uma linha** num diff.
 */
import type { Document } from 'yaml';
import { ErroEsperado } from '../erros.ts';
import { editarSeloComCommit, lerSelos } from './arquivo.ts';
import { lerTabelaDeEquipes } from './csv.ts';
import type { GitSelos } from './git.ts';
import { type CandidatoAMembro, normalizar, resolverUsuarios } from './nomes.ts';
import type { Pessoa } from './schema.ts';

export interface CelulaImportada {
  /** O slug do selo no `selos.yaml`. */
  readonly selo: string;
  /** A coluna do CSV de onde ela veio. */
  readonly coluna: string;
  readonly linha: string;
  readonly pessoas: readonly Pessoa[];
  /** A linha não existia na grade e vai nascer com a importação. */
  readonly linhaNova: boolean;
}

export interface ResultadoDaImportacao {
  readonly aplicado: boolean;
  readonly commit: string | undefined;
  readonly celulas: readonly CelulaImportada[];
  readonly atribuicoes: number;
  /** Pessoas distintas que entraram na grade. */
  readonly pessoas: number;
  readonly avisos: readonly string[];
  readonly mensagemDoCommit: string;
}

export function importarEquipesCsv<M extends CandidatoAMembro>(opcoes: {
  readonly caminhoDoCsv: string;
  readonly membros: readonly M[];
  readonly aplicar: boolean;
  readonly git?: GitSelos | undefined;
  readonly caminho?: string | undefined;
  readonly colunaChave?: string | undefined;
}): ResultadoDaImportacao {
  const tabela = lerTabelaDeEquipes(opcoes.caminhoDoCsv, opcoes.colunaChave);
  const selos = lerSelos(opcoes.caminho);
  const avisos: string[] = [];

  // A coluna do CSV casa com o selo pelo `nome` (`RealPolitik`), e com o slug
  // como queda. O `nome` é a autoridade porque é ele que o template recebe em
  // `{{selo}}` e o que `assign_by_team` usa como coluna.
  const porColuna = new Map<string, string>();
  for (const coluna of tabela.equipes.keys()) {
    const alvo = normalizar(coluna);
    const slug = Object.entries(selos).find(
      ([chave, selo]) => normalizar(selo.nome) === alvo || normalizar(chave) === alvo,
    )?.[0];
    if (slug === undefined) {
      avisos.push(
        `a coluna '${coluna}' do CSV não tem selo correspondente no cadastro e foi ignorada ` +
          '(nenhum selo tem esse `nome`)',
      );
      continue;
    }
    porColuna.set(coluna, slug);
  }

  if (porColuna.size === 0) {
    throw new ErroEsperado(
      `nenhuma coluna de ${opcoes.caminhoDoCsv} casou com um selo do cadastro.`,
      `As colunas do CSV são: ${[...tabela.equipes.keys()].join(', ')}. Os selos cadastrados são: ` +
        `${Object.keys(selos).join(', ')}.`,
    );
  }

  // Todos os nomes da tabela de uma vez: é o que faz a falha ser agregada.
  const todos: string[] = [];
  for (const [coluna, linhas] of tabela.equipes) {
    if (!porColuna.has(coluna)) continue;
    for (const { pessoas } of linhas) for (const nome of pessoas) if (!todos.includes(nome)) todos.push(nome);
  }
  const resolvidos = new Map(resolverUsuarios(opcoes.membros, todos).map((r) => [r.rotulo, r.membro]));

  const celulas: CelulaImportada[] = [];
  const idsDistintos = new Set<number>();
  for (const [coluna, linhas] of tabela.equipes) {
    const slug = porColuna.get(coluna);
    if (slug === undefined) continue;
    const grade = selos[slug]?.grade ?? {};
    for (const { linha, pessoas } of linhas) {
      const convertidas = pessoas.map((rotulo) => {
        const membro = resolvidos.get(rotulo) as M;
        idsDistintos.add(membro.id);
        // `rotulo` só é guardado quando difere do nome de hoje: repetir o mesmo
        // texto duas vezes por pessoa é ruído num arquivo que gente lê.
        return membro.username === rotulo
          ? { id: membro.id, nome: membro.username }
          : { id: membro.id, nome: membro.username, rotulo };
      });
      celulas.push({ selo: slug, coluna, linha, pessoas: convertidas, linhaNova: !(linha in grade) });
    }
  }

  const atribuicoes = celulas.reduce((total, c) => total + c.pessoas.length, 0);
  const mensagemDoCommit =
    `selo: importa equipes.csv — ${celulas.length} células em ${porColuna.size} selos, ` +
    `${atribuicoes} atribuições (${idsDistintos.size} pessoas)`;

  const base = {
    celulas,
    atribuicoes,
    pessoas: idsDistintos.size,
    avisos,
    mensagemDoCommit,
  };

  if (!opcoes.aplicar) return { ...base, aplicado: false, commit: undefined };

  if (!opcoes.git) {
    throw new ErroEsperado(
      'a importação escreve no cadastro, e toda escrita no cadastro termina em commit (§4.4).',
      'Isto é erro de programação, não de uso: a ferramenta precisa passar a camada git.',
    );
  }

  const r = editarSeloComCommit({
    git: opcoes.git,
    mensagem: mensagemDoCommit,
    ...(opcoes.caminho === undefined ? {} : { caminho: opcoes.caminho }),
    mutacao: (documento) => {
      for (const celula of celulas) escreverCelula(documento, celula);
      return celulas.length > 0;
    },
  });

  return { ...base, aplicado: r.mudou, commit: r.commit };
}

function escreverCelula(documento: Document, celula: CelulaImportada): void {
  const no = documento.createNode(celula.pessoas.map((p) => ({ ...p })));
  // Sequência em bloco (uma pessoa por linha) com o mapa de cada pessoa em
  // estilo compacto: é o formato que faz o diff de uma remoção ser uma linha.
  if (celula.pessoas.length === 0) no.flow = true;
  else for (const item of no.items) (item as { flow?: boolean }).flow = true;
  documento.setIn([celula.selo, 'grade', celula.linha], no);
}
