/**
 * Onde os templates moram: `templates/*.yaml` **neste repo** (B1b do plano).
 *
 * Como o `selos.yaml`, são relidos a cada leitura — quem der `git pull` ou editar
 * à mão tem de ser visto sem reiniciar o processo.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import type { Ambiente } from '../ambiente.ts';
import { ErroEsperado } from '../erros.ts';
import { parsearTemplate, type Template } from './parse.ts';

/**
 * A `raiz` é **obrigatória**: quem monta o caminho é a borda, uma vez, e o
 * resultado viaja em `Ambiente.diretorioDeTemplates` (▲1).
 */
export function diretorioDeTemplates(raiz: string): string {
  return join(raiz, 'templates');
}

export interface TemplateEmDisco {
  /** O nome sem extensão — é o que a ferramenta recebe. */
  readonly slug: string;
  readonly caminho: string;
  readonly texto: string;
  /**
   * `sha256` do **texto do arquivo**, não do objeto. É o que a procedência grava
   * (`template_sha`), e tem de mudar quando um comentário muda: o comentário faz
   * parte do que foi revisado.
   */
  readonly sha: string;
  readonly template: Template;
}

export function slugsDeTemplates(ambiente: Ambiente): readonly string[] {
  const dir = ambiente.diretorioDeTemplates;
  let entradas: string[];
  try {
    entradas = readdirSync(dir);
  } catch {
    throw new ErroEsperado(
      `o diretório de templates não foi encontrado em ${dir}.`,
      'Os templates moram neste repo, versionados em git (B1b). CLICKUP_MCP_RAIZ aponta a raiz.',
    );
  }
  return entradas
    .filter((n) => extname(n) === '.yaml' || extname(n) === '.yml')
    .map((n) => basename(n, extname(n)))
    .sort();
}

export function lerTemplate(ambiente: Ambiente, ref: string): TemplateEmDisco {
  const dir = ambiente.diretorioDeTemplates;
  const slug = ref.trim().replace(/\.ya?ml$/, '');
  const disponiveis = slugsDeTemplates(ambiente);
  if (!disponiveis.includes(slug)) {
    throw new ErroEsperado(
      `template '${ref}' não existe em ${dir}/.`,
      `Os templates são: ${disponiveis.join(', ')}.`,
    );
  }

  const caminho = join(dir, `${slug}.yaml`);
  const texto = readFileSync(caminho, 'utf8');
  return {
    slug,
    caminho,
    texto,
    sha: createHash('sha256').update(texto).digest('hex'),
    template: parsearTemplate(texto, `templates/${slug}.yaml`),
  };
}

/** Todos, já validados — é o que o CI usa para reprovar template inválido. */
export function lerTodosOsTemplates(ambiente: Ambiente): readonly TemplateEmDisco[] {
  return slugsDeTemplates(ambiente).map((slug) => lerTemplate(ambiente, slug));
}
