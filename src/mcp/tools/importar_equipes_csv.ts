import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { lerCacheDeMembros } from '../../core/clickup/membros.ts';
import { ErroEsperado } from '../../core/erros.ts';
import type { GitSelos } from '../../core/selos/git.ts';
import type { Ambiente } from '../../core/ambiente.ts';
import { importarEquipesCsv } from '../../core/selos/importar.ts';

export const SAIDA = z.object({
  aplicado: z.boolean(),
  commit: z.string().optional(),
  mensagem_do_commit: z.string(),
  celulas: z.number(),
  atribuicoes: z.number(),
  pessoas: z.number(),
  linhas_novas: z.array(z.string()),
  grade: z.array(
    z.object({
      selo: z.string(),
      linha: z.string(),
      pessoas: z.array(z.string()),
    }),
  ),
  avisos: z.array(z.string()),
});

export type Saida = z.infer<typeof SAIDA>;

/**
 * O `equipes.csv` virando grade. **O padrão é só mostrar**: `aplicar: true` é que
 * escreve e commita.
 *
 * O padrão não é timidez — é que a importação resolve 30 células de uma vez, e um
 * nome que casou com a pessoa errada é o tipo de erro que ninguém revisa depois
 * de já estar gravado. Mostrar primeiro é o mesmo princípio de `planejar` antes
 * de `aplicar`.
 */
export function importar(opcoes: {
  readonly ambiente: Ambiente;
  readonly db: DatabaseSync;
  readonly git: GitSelos;
  readonly caminhoDoCsv: string;
  readonly aplicar?: boolean;
  readonly colunaChave?: string | undefined;
}): Saida {
  const membros = lerCacheDeMembros(opcoes.db);
  if (membros.length === 0) {
    throw new ErroEsperado(
      'o cache de membros está vazio, e sem ele não há como resolver os nomes do CSV em ids.',
      'Chame `membros` com `atualizar: true` primeiro — é uma requisição e nenhuma escrita.',
    );
  }

  const r = importarEquipesCsv({
    ambiente: opcoes.ambiente,
    caminhoDoCsv: opcoes.caminhoDoCsv,
    membros,
    aplicar: opcoes.aplicar ?? false,
    git: opcoes.git,
    ...(opcoes.colunaChave === undefined ? {} : { colunaChave: opcoes.colunaChave }),
  });

  return {
    aplicado: r.aplicado,
    ...(r.commit === undefined ? {} : { commit: r.commit }),
    mensagem_do_commit: r.mensagemDoCommit,
    celulas: r.celulas.length,
    atribuicoes: r.atribuicoes,
    pessoas: r.pessoas,
    linhas_novas: r.celulas.filter((c) => c.linhaNova).map((c) => `${c.selo}/${c.linha}`),
    grade: r.celulas.map((c) => ({
      selo: c.selo,
      linha: c.linha,
      // O rótulo de origem ao lado do nome de hoje: é o que deixa a conferência
      // humana possível sem abrir o CSV do lado.
      pessoas: c.pessoas.map((p) => (p.rotulo && p.rotulo !== p.nome ? `${p.nome} (${p.rotulo})` : p.nome)),
    })),
    avisos: [...r.avisos],
  };
}

/** O texto é o contrato (§3.4). */
export function comoTexto(s: Saida): string {
  const linhas: string[] = [
    s.aplicado
      ? `Grade importada e commitada (${s.commit?.slice(0, 7)}): ${s.mensagem_do_commit}`
      : `Prévia, NADA foi escrito: ${s.celulas} células, ${s.atribuicoes} atribuições, ${s.pessoas} pessoas.`,
    '',
  ];

  let seloAtual = '';
  for (const c of s.grade) {
    if (c.selo !== seloAtual) {
      linhas.push(`${c.selo}:`);
      seloAtual = c.selo;
    }
    linhas.push(`  ${c.linha.padEnd(10)} ${c.pessoas.length > 0 ? c.pessoas.join(', ') : '(ninguém)'}`);
  }

  if (s.linhas_novas.length > 0) {
    linhas.push('', `Linhas que nascem com a importação: ${s.linhas_novas.join(', ')}`);
  }
  if (s.avisos.length > 0) linhas.push('', ...s.avisos.map((a) => `aviso: ${a}`));
  if (!s.aplicado) {
    linhas.push(
      '',
      'Confira o nome de hoje e o rótulo de origem entre parênteses. Para gravar, repita com ' +
        '`aplicar: true` — a escrita termina em um commit, e o `push` é seu.',
    );
  }
  return linhas.join('\n');
}
