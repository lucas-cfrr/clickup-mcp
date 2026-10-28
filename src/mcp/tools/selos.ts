import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { Ambiente } from '../../core/ambiente.ts';
import { lerCacheDeMembros } from '../../core/clickup/membros.ts';
import { lerSelo, lerSelos } from '../../core/selos/arquivo.ts';
import {
  adicionarTarefaAoSelo,
  atribuirPessoa,
  definirSpaceDoSelo,
  desatribuirPessoa,
  removerTarefaDoSelo,
  type ResultadoDoDelta,
} from '../../core/selos/deltas.ts';
import type { GitSelos } from '../../core/selos/git.ts';

export const SAIDA_DELTA = z.object({
  mudou: z.boolean(),
  commit: z.string().optional(),
  mensagem_do_commit: z.string(),
  detalhe: z.string(),
  selo: z.string(),
  linha: z.string(),
  celula: z.array(z.string()),
});

export type SaidaDeDelta = z.infer<typeof SAIDA_DELTA>;

/** O delta de `space_padrao` (4b.1): sem `linha` e sem `celula`, que não há. */
export const SAIDA_SPACE = z.object({
  mudou: z.boolean(),
  commit: z.string().optional(),
  mensagem_do_commit: z.string(),
  detalhe: z.string(),
  selo: z.string(),
  space_padrao: z.string(),
});

export type SaidaDeSpace = z.infer<typeof SAIDA_SPACE>;

export const SAIDA_LISTAR = z.object({
  selos: z.array(
    z.object({
      selo: z.string(),
      nome: z.string(),
      space_padrao: z.string().optional(),
      linhas: z.number(),
      linhas_vazias: z.array(z.string()),
      pessoas: z.number(),
    }),
  ),
});

export const SAIDA_LER = z.object({
  selo: z.string(),
  nome: z.string(),
  space_padrao: z.string().optional(),
  vars: z.record(z.string(), z.string()).optional(),
  grade: z.array(
    z.object({
      linha: z.string(),
      pessoas: z.array(z.object({ id: z.number(), nome: z.string(), rotulo: z.string().optional() })),
    }),
  ),
});

export type SaidaDeListar = z.infer<typeof SAIDA_LISTAR>;
export type SaidaDeLer = z.infer<typeof SAIDA_LER>;

interface Contexto {
  readonly ambiente: Ambiente;
  readonly db: DatabaseSync;
  readonly git: GitSelos;
}

/** Os quatro deltas, com a célula resultante na resposta — é o que fecha o ciclo. */
export const deltas = {
  adicionarTarefa: (c: Contexto, selo: string, linha: string): SaidaDeDelta =>
    comCelula(c, adicionarTarefaAoSelo({ ambiente: c.ambiente, selo, linha, git: c.git })),

  removerTarefa: (c: Contexto, selo: string, linha: string): SaidaDeDelta =>
    comCelula(c, removerTarefaDoSelo({ ambiente: c.ambiente, selo, linha, git: c.git })),

  atribuir: (c: Contexto, selo: string, linha: string, pessoa: string): SaidaDeDelta =>
    comCelula(
      c,
      atribuirPessoa({
        ambiente: c.ambiente,
        selo,
        linha,
        pessoa,
        git: c.git,
        membros: lerCacheDeMembros(c.db, { incluirAusentes: true }),
      }),
    ),

  desatribuir: (c: Contexto, selo: string, linha: string, pessoa: string): SaidaDeDelta =>
    comCelula(
      c,
      desatribuirPessoa({
        ambiente: c.ambiente,
        selo,
        linha,
        pessoa,
        git: c.git,
        membros: lerCacheDeMembros(c.db, { incluirAusentes: true }),
      }),
    ),
};

/** O quinto delta (4b.1): o `space_padrao`, que a dash de status lê do cadastro. */
export function definirSpace(c: Contexto, selo: string, space: string): SaidaDeSpace {
  const r = definirSpaceDoSelo({ ambiente: c.ambiente, selo, space, git: c.git });
  return {
    mudou: r.mudou,
    ...(r.commit === undefined ? {} : { commit: r.commit }),
    mensagem_do_commit: r.mensagem,
    detalhe: r.detalhe,
    selo: r.selo,
    space_padrao: r.spacePadrao,
  };
}

export function textoDoSpace(s: SaidaDeSpace): string {
  const linhas = [
    s.mudou ? `Feito, e commitado (${s.commit?.slice(0, 7)}): ${s.mensagem_do_commit}` : 'Nada mudou.',
    s.detalhe,
    '',
    `O selo '${s.selo}' aponta para o space ${s.space_padrao}: é o destino padrão de um aplicar e o ` +
      'recorte dele na dash de status.',
  ];
  if (s.mudou) {
    linhas.push('', 'O commit está local. O `git push` é seu — a grade só é a mesma para todos depois dele.');
  }
  return linhas.join('\n');
}

/**
 * A célula **depois** do delta vai na resposta. É o que torna a conferência
 * barata: quem pediu "+ Kevin em Design" vê quem está em Design agora, sem uma
 * segunda chamada e sem precisar confiar na própria memória do estado anterior.
 */
function comCelula(c: Contexto, r: ResultadoDoDelta): SaidaDeDelta {
  let celula: string[] = [];
  try {
    const { selo } = lerSelo(c.ambiente, r.selo);
    celula = (selo.grade[r.linha] ?? []).map(
      (p) => `${p.nome} (id ${p.id}${p.rotulo && p.rotulo !== p.nome ? `, rótulo '${p.rotulo}'` : ''})`,
    );
  } catch {
    // A linha pode ter deixado de existir (foi isso que o delta fez).
    celula = [];
  }

  return {
    mudou: r.mudou,
    ...(r.commit === undefined ? {} : { commit: r.commit }),
    mensagem_do_commit: r.mensagem,
    detalhe: r.detalhe,
    selo: r.selo,
    linha: r.linha,
    celula,
  };
}

export function textoDoDelta(s: SaidaDeDelta): string {
  const linhas = [
    s.mudou ? `Feito, e commitado (${s.commit?.slice(0, 7)}): ${s.mensagem_do_commit}` : 'Nada mudou.',
    s.detalhe,
  ];
  linhas.push('', `${s.selo}/${s.linha} agora: ${s.celula.length > 0 ? s.celula.join(', ') : '(ninguém)'}`);
  if (s.mudou) {
    linhas.push('', 'O commit está local. O `git push` é seu — a grade só é a mesma para todos depois dele.');
  }
  return linhas.join('\n');
}

export function listarSelos(ambiente: Ambiente): SaidaDeListar {
  const selos = lerSelos(ambiente);
  return {
    selos: Object.entries(selos).map(([slug, selo]) => {
      const celulas = Object.entries(selo.grade);
      const ids = new Set(celulas.flatMap(([, pessoas]) => pessoas.map((p) => p.id)));
      return {
        selo: slug,
        nome: selo.nome,
        ...(selo.space_padrao === undefined ? {} : { space_padrao: selo.space_padrao }),
        linhas: celulas.length,
        linhas_vazias: celulas.filter(([, pessoas]) => pessoas.length === 0).map(([linha]) => linha),
        pessoas: ids.size,
      };
    }),
  };
}

/** O texto é lido por gente e por modelo (§3.4), então o plural é certo. */
function plural(n: number, singular: string): string {
  return `${n} ${singular}${n === 1 ? '' : 's'}`;
}

export function textoDeListar(s: SaidaDeListar): string {
  const linhas = [plural(s.selos.length, 'selo') + ':'];
  for (const x of s.selos) {
    const space = x.space_padrao ? ` space ${x.space_padrao}` : ' sem space padrão';
    linhas.push(
      `  ${x.selo.padEnd(12)} ${x.nome.padEnd(12)} ${plural(x.linhas, 'linha')}, ` +
        `${plural(x.pessoas, 'pessoa')},${space}`,
    );
    if (x.linhas_vazias.length > 0) {
      // Linha vazia é dita, não escondida: "sem responsável" por acidente é
      // exatamente o que o §4.3 quer evitar.
      linhas.push(`    sem ninguém: ${x.linhas_vazias.join(', ')}`);
    }
  }
  return linhas.join('\n');
}

export function lerSeloCompleto(ambiente: Ambiente, procurado: string): SaidaDeLer {
  const { slug, selo } = lerSelo(ambiente, procurado);
  return {
    selo: slug,
    nome: selo.nome,
    ...(selo.space_padrao === undefined ? {} : { space_padrao: selo.space_padrao }),
    ...(selo.vars === undefined ? {} : { vars: selo.vars }),
    grade: Object.entries(selo.grade).map(([linha, pessoas]) => ({
      linha,
      pessoas: pessoas.map((p) => ({
        id: p.id,
        nome: p.nome,
        ...(p.rotulo === undefined ? {} : { rotulo: p.rotulo }),
      })),
    })),
  };
}

export function textoDeLer(s: SaidaDeLer): string {
  const linhas = [`${s.nome} (${s.selo})${s.space_padrao ? ` — space ${s.space_padrao}` : ''}`];
  if (s.vars)
    linhas.push(
      `vars: ${Object.entries(s.vars)
        .map(([k, v]) => `${k}=${v}`)
        .join(', ')}`,
    );
  linhas.push('');
  for (const { linha, pessoas } of s.grade) {
    const quem = pessoas
      .map((p) => (p.rotulo && p.rotulo !== p.nome ? `${p.nome} (${p.rotulo})` : p.nome))
      .join(', ');
    linhas.push(`  ${linha.padEnd(10)} ${quem || '(ninguém)'}`);
  }
  linhas.push(
    '',
    'O nome da linha casa com a tarefa por "contém": `Copy` pega `Copy`, `Copywriting` e ' +
      '`Copy Combo`. O plano mostra, por tarefa, qual linha casou.',
  );
  return linhas.join('\n');
}
