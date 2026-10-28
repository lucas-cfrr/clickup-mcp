import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { Ambiente } from '../../core/ambiente.ts';
import { lerCacheDeMembros } from '../../core/clickup/membros.ts';
import { lerSelo, lerSelos } from '../../core/selos/arquivo.ts';
import {
  adicionarTarefaAoSelo,
  atribuirPessoa,
  definirDestinoDoTemplate,
  definirSpaceDoSelo,
  desatribuirPessoa,
  removerTarefaDoSelo,
  type ResultadoDoDelta,
} from '../../core/selos/deltas.ts';
import type { GitSelos } from '../../core/selos/git.ts';
import { parsearDestino } from '../../core/plano/destino.ts';
import { lerTemplate, slugsDeTemplates } from '../../core/template/arquivo.ts';
import { ehErroEsperado, ErroEsperado } from '../../core/erros.ts';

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

/**
 * O delta de destino padrão: tem `template`, que o de space não tem, e
 * `fora_da_allowlist`, que é **aviso e não recusa** — ver `definirDestino`.
 */
export const SAIDA_DESTINO = z.object({
  mudou: z.boolean(),
  commit: z.string().optional(),
  mensagem_do_commit: z.string(),
  detalhe: z.string(),
  selo: z.string(),
  template: z.string(),
  destino: z.string(),
  fora_da_allowlist: z.boolean(),
});

export type SaidaDeDestino = z.infer<typeof SAIDA_DESTINO>;

export const SAIDA_LISTAR = z.object({
  selos: z.array(
    z.object({
      selo: z.string(),
      nome: z.string(),
      space_padrao: z.string().optional(),
      destinos: z.record(z.string(), z.string()).optional(),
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
  destinos: z.record(z.string(), z.string()).optional(),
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

/** A frase do B1, uma só: o commit é da ferramenta, o envio é da pessoa. */
const PUSH_E_SEU = 'O commit está local. O `git push` é seu — a grade só é a mesma para todos depois dele.';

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
    linhas.push('', PUSH_E_SEU);
  }
  return linhas.join('\n');
}

/**
 * O sexto delta: o local padrão de criação de um template num selo.
 *
 * Duas decisões moram **aqui**, na borda, e não no núcleo:
 *
 * 1. **O slug do template é conferido**, e slug desconhecido recusa listando os
 *    que existem. É aqui porque é aqui que `lerTemplate` está à mão: o núcleo do
 *    cadastro não lê `templates/`, e fazê-lo ler seria o cadastro passando a
 *    depender da outra metade do produto para validar um campo seu.
 * 2. **Destino fora da allowlist AVISA, não recusa.** A allowlist é
 *    `CLICKUP_WRITE_SCOPE` do host de quem está rodando agora; o cadastro é
 *    compartilhado por git e vale para a equipe. Recusar faria quem tem o escopo
 *    só do space de testes não conseguir cadastrar o destino de produção — e o
 *    cadastro não escreve nada no ClickUp. Quem recusa de verdade é o `aplicar`,
 *    no momento em que a escrita ia acontecer.
 */
export function definirDestino(c: Contexto, selo: string, template: string, destino: string): SaidaDeDestino {
  const slugDoTemplate = exigirTemplate(c.ambiente, template);
  const r = definirDestinoDoTemplate({
    ambiente: c.ambiente,
    selo,
    template: slugDoTemplate,
    destino,
    git: c.git,
  });

  const alvo = parsearDestino(r.destino);
  const permitido = c.ambiente.escopoDeEscrita.some((p) => p.tipo === alvo.tipo && p.id === alvo.id);

  return {
    mudou: r.mudou,
    ...(r.commit === undefined ? {} : { commit: r.commit }),
    mensagem_do_commit: r.mensagem,
    detalhe: r.detalhe,
    selo: r.selo,
    template: r.template,
    destino: r.destino,
    fora_da_allowlist: !permitido,
  };
}

/** O slug como está no arquivo, ou a recusa que lista os templates que existem. */
function exigirTemplate(ambiente: Ambiente, pedido: string): string {
  try {
    return lerTemplate(ambiente, pedido).slug;
  } catch (erro) {
    if (!ehErroEsperado(erro)) throw erro;
    throw new ErroEsperado(
      `não existe template '${pedido}'.`,
      `Os templates são: ${[...slugsDeTemplates(ambiente)].join(', ')}. O destino é cadastrado por ` +
        'template, então um slug que não existe seria um padrão que nunca vale.',
    );
  }
}

export function textoDoDestino(s: SaidaDeDestino): string {
  const linhas = [
    s.mudou ? `Feito, e commitado (${s.commit?.slice(0, 7)}): ${s.mensagem_do_commit}` : 'Nada mudou.',
    s.detalhe,
    '',
    `O template '${s.template}' do selo '${s.selo}' passa a nascer em ${s.destino} quando ` +
      '`planejar` e `aplicar` forem chamados sem `destino`. Destino passado na chamada continua ' +
      'ganhando deste padrão.',
  ];
  if (s.fora_da_allowlist) {
    // Aviso, não recusa: ver o cabeçalho de `definirDestino`.
    linhas.push(
      '',
      `aviso: ${s.destino} está fora da allowlist de escrita DESTE processo, então um \`aplicar\` ` +
        'aqui seria recusado. O cadastro valeu de todo modo — ele é da equipe, e a allowlist é do ' +
        'host. Para escrever nele, ajuste CLICKUP_WRITE_SCOPE no bloco "env" da config do host.',
    );
  }
  if (s.mudou) {
    linhas.push('', PUSH_E_SEU);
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
    linhas.push('', PUSH_E_SEU);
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
        ...(selo.destinos === undefined ? {} : { destinos: selo.destinos }),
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
    ...(selo.destinos === undefined ? {} : { destinos: selo.destinos }),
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
