/**
 * Tarefa 1.2: ler e escrever `selos/selos.yaml`.
 *
 * Três decisões do §4.4 que não se deduzem do código:
 *
 * 1. **O arquivo é reaberto a cada leitura.** Quem edita à mão ou dá `git pull`
 *    tem de ser visto sem reiniciar o processo — e num MCP local o processo vive
 *    enquanto o host viver. Não há cache aqui, de propósito.
 * 2. **A escrita usa a Document API do `yaml`**, nunca `stringify` de objeto: o
 *    arquivo tem comentário de uso e pode ganhar âncora, e reserializar perde os
 *    dois. Perder o comentário é perder a documentação de quem mantém a grade.
 * 3. **Nunca se salva a partir do objeto em memória de uma leitura antiga**: a
 *    mutação recebe um documento relido agora, e o resultado é validado antes de
 *    virar bytes no disco.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Document, parseDocument } from 'yaml';
import { raizDoRepo } from '../../lib/config.ts';
import { ErroEsperado } from '../erros.ts';
import type { GitSelos } from './git.ts';
import { normalizar } from './nomes.ts';
import { type ArquivoDeSelos, type Pessoa, type Selo, validarSelos } from './schema.ts';

/** Repo único (B1b): o cadastro mora neste repo, não num diretório configurável. */
export function caminhoDoArquivoDeSelos(raiz: string = raizDoRepo()): string {
  return join(raiz, 'selos', 'selos.yaml');
}

/** Marcador de conflito de merge, que o parser do YAML reportaria como sintaxe. */
const MARCADORES = /^(<<<<<<<|=======|>>>>>>>)/;

function recusarConflito(texto: string, caminho: string): void {
  const linhas = texto.split('\n');
  for (const [i, linha] of linhas.entries()) {
    if (MARCADORES.test(linha)) {
      throw new ErroEsperado(
        `${caminho} tem marcador de conflito de merge na linha ${i + 1}: ${linha.trim()}`,
        'Resolva o conflito e commite antes de mexer no cadastro. Duas pessoas editaram o mesmo ' +
          'selo, e o git está esperando você decidir qual grade vale (§4.1).',
      );
    }
  }
}

function lerTexto(caminho: string): string {
  try {
    return readFileSync(caminho, 'utf8');
  } catch {
    throw new ErroEsperado(
      `o cadastro de selo não foi encontrado em ${caminho}.`,
      'Ele mora neste repo, versionado em git (B1b). Se o caminho estiver errado, ' +
        'CLICKUP_MCP_RAIZ aponta a raiz do repo.',
    );
  }
}

/** O documento `yaml` cru, para a escrita preservar comentário e âncora. */
export function lerDocumentoDeSelos(caminho: string = caminhoDoArquivoDeSelos()): {
  documento: Document;
  selos: ArquivoDeSelos;
} {
  const texto = lerTexto(caminho);
  recusarConflito(texto, caminho);

  const documento = parseDocument(texto);
  if (documento.errors.length > 0) {
    throw new ErroEsperado(
      `${caminho} não é YAML válido: ${documento.errors.map((e) => e.message).join('; ')}`,
      'O arquivo é editável à mão, então erro de indentação acontece. `git diff` mostra o que mudou.',
    );
  }

  return { documento, selos: validarSelos(documento.toJS() ?? {}, caminho) };
}

/** A grade inteira, relida do disco agora. */
export function lerSelos(caminho: string = caminhoDoArquivoDeSelos()): ArquivoDeSelos {
  return lerDocumentoDeSelos(caminho).selos;
}

/**
 * Um selo, achado **sem diferenciar acento e maiúscula** (§4.3). Devolve também o
 * `slug` como está escrito no arquivo, porque é ele que vai na mensagem de commit
 * do delta e no texto das ferramentas.
 */
export function lerSelo(
  procurado: string,
  caminho: string = caminhoDoArquivoDeSelos(),
): { slug: string; selo: Selo } {
  const selos = lerSelos(caminho);
  const alvo = normalizar(procurado);
  for (const [slug, selo] of Object.entries(selos)) {
    if (normalizar(slug) === alvo) return { slug, selo };
  }
  const disponiveis = Object.keys(selos);
  throw new ErroEsperado(
    `não existe selo '${procurado}' no cadastro.`,
    disponiveis.length > 0
      ? `Os selos cadastrados são: ${disponiveis.join(', ')}.`
      : `O cadastro em ${caminho} está sem nenhum selo.`,
  );
}

/**
 * A mutação de um delta: recebe o documento **relido agora** e a grade validada,
 * e devolve se mudou alguma coisa. `false` é caminho normal, não erro — pedir
 * para adicionar quem já está na célula não é falha, é não fazer nada.
 */
export type MutacaoDeSelos = (documento: Document, selos: ArquivoDeSelos) => boolean;

/**
 * Relê, aplica a mutação, **valida o resultado** e grava. Sem git: é o primitivo
 * que `editarSeloComCommit` usa, e o que torna o arquivo testável sem repositório.
 */
export function editarArquivoDeSelos(
  mutacao: MutacaoDeSelos,
  caminho: string = caminhoDoArquivoDeSelos(),
): boolean {
  const { documento, selos } = lerDocumentoDeSelos(caminho);
  if (!mutacao(documento, selos)) return false;

  // A validação depois da mutação é o que impede uma ferramenta de gravar um
  // cadastro que ela mesma não conseguiria ler depois.
  validarSelos(documento.toJS() ?? {}, caminho);

  // `lineWidth: 0` desliga o embrulho de linha do `yaml`. Sem isso o default de
  // 80 colunas parte uma pessoa de nome longo em cinco linhas, e aí a decisão de
  // "uma pessoa por linha" (§4.1, diff legível) deixa de valer justamente para
  // quem tem nome comprido — que é metade do cadastro de hoje.
  const texto = documento.toString({ lineWidth: 0 });
  writeFileSync(caminho, texto.endsWith('\n') ? texto : `${texto}\n`, 'utf8');
  return true;
}

export interface ResultadoDoDelta {
  /** `false` quando o delta não tinha nada a fazer (pedir o que já está lá). */
  readonly mudou: boolean;
  /** O sha do commit, quando houve mudança. `push` é do humano (§4.4). */
  readonly commit: string | undefined;
}

/**
 * O delta completo do §4.4: recusa arquivo sujo, edita, valida e **commita**.
 *
 * A recusa com arquivo sujo não é zelo: misturar edição manual com edição de
 * ferramenta num commit só é como a mensagem de commit deixa de dizer a verdade —
 * e a mensagem é o que faz o `git log` valer como trilha (§4.1).
 */
export function editarSeloComCommit(edicao: {
  readonly mutacao: MutacaoDeSelos;
  readonly mensagem: string;
  readonly git: GitSelos;
  readonly caminho?: string;
}): ResultadoDoDelta {
  const caminho = edicao.caminho ?? caminhoDoArquivoDeSelos();

  if (edicao.git.estaSujo()) {
    throw new ErroEsperado(
      'o cadastro de selo já está modificado e não commitado.',
      'Commite ou descarte a edição à mão antes (`git diff selos/selos.yaml` mostra o que há). ' +
        'Um delta que carregasse essa edição faria a mensagem de commit mentir sobre o que mudou.',
    );
  }

  if (!editarArquivoDeSelos(edicao.mutacao, caminho)) return { mudou: false, commit: undefined };

  return { mudou: true, commit: edicao.git.commitar(edicao.mensagem) };
}

/**
 * Escreve uma célula inteira: **sequência em bloco de mapas compactos**, uma
 * pessoa por linha. Vive aqui, e não em quem chama, porque a importação e os
 * quatro deltas precisam do MESMO formato — duas implementações divergiriam, e
 * o diff de uma remoção deixaria de ser uma linha num dos dois caminhos (§4.1).
 *
 * Célula vazia sai como `[]` em estilo compacto: a linha FICA, com a célula
 * vazia (§4.3), e um bloco vazio seria YAML esquisito.
 */
export function escreverCelula(
  documento: Document,
  selo: string,
  linha: string,
  pessoas: readonly Pessoa[],
): void {
  const no = documento.createNode(pessoas.map((p) => ({ ...p })));
  if (pessoas.length === 0) no.flow = true;
  else for (const item of no.items) (item as { flow?: boolean }).flow = true;
  documento.setIn([selo, 'grade', linha], no);
}

/** Uma pessoa como item de célula, no mesmo estilo compacto. */
export function noDePessoa(documento: Document, pessoa: Pessoa): unknown {
  const no = documento.createNode({ ...pessoa });
  (no as { flow?: boolean }).flow = true;
  return no;
}
