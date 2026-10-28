import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { lerCacheDeMembros } from '../../core/clickup/membros.ts';
import type { Ambiente } from '../../core/ambiente.ts';
import { type Conferencia, conferirSelos, fraseDoGit } from '../../core/selos/conferencia.ts';
import type { GitSelos } from '../../core/selos/git.ts';
import { lerSelos } from '../../core/selos/arquivo.ts';
import { normalizar } from '../../core/selos/nomes.ts';
import { slugsDeTemplates } from '../../core/template/arquivo.ts';

export const SAIDA = z.object({
  em_ordem: z.boolean(),
  pessoas_conferidas: z.number(),
  membros_no_cache: z.number(),
  desaparecidos: z.array(
    z.object({
      selo: z.string(),
      linha: z.string(),
      id: z.number(),
      nome: z.string(),
      visto_por_ultimo_em: z.string().optional(),
      fora_do_cache: z.boolean(),
    }),
  ),
  nomes_mudados: z.array(
    z.object({
      selo: z.string(),
      linha: z.string(),
      id: z.number(),
      nome_no_cadastro: z.string(),
      nome_no_clickup: z.string(),
    }),
  ),
  linhas_vazias: z.array(z.object({ selo: z.string(), linha: z.string() })),
  /**
   * Destino padrão cadastrado para um template que não existe mais em
   * `templates/`. É deriva do mesmo tipo que id morto, e pelo mesmo motivo
   * precisa ser dita: ela **não** dá erro — a resolução cai para o
   * `space_padrao` e a lista nasce solta na raiz do space, que é o lugar errado
   * parecendo o certo.
   */
  destinos_orfaos: z.array(z.object({ selo: z.string(), template: z.string(), destino: z.string() })),
  git: z.object({
    sujo: z.boolean(),
    a_frente: z.number(),
    atras: z.number(),
    buscado_em: z.string().optional(),
    sem_remoto: z.boolean(),
    aviso: z.string().optional(),
  }),
});

export type Saida = z.infer<typeof SAIDA>;

/**
 * A deriva do cadastro, nas três listas do §4.3 mais o estado do git. **Não
 * conserta nada**: a correção é delta, e delta é escolha de quem conhece o time.
 */
export function conferir(opcoes: {
  readonly ambiente: Ambiente;
  readonly db: DatabaseSync;
  readonly git: GitSelos;
  readonly selo?: string | undefined;
}): Saida {
  const c = conferirSelos({
    ambiente: opcoes.ambiente,
    membros: lerCacheDeMembros(opcoes.db, { incluirAusentes: true }),
    git: opcoes.git,
    ...(opcoes.selo === undefined ? {} : { selo: opcoes.selo }),
  });

  const aviso = fraseDoGit(c.git);
  const orfaos = destinosOrfaos(opcoes.ambiente, opcoes.selo);

  return {
    em_ordem: estaEmOrdem(c) && orfaos.length === 0,
    pessoas_conferidas: c.pessoasConferidas,
    membros_no_cache: c.membrosNoCache,
    desaparecidos: c.desaparecidos.map((d) => ({
      selo: d.selo,
      linha: d.linha,
      id: d.pessoa.id,
      nome: d.pessoa.nome,
      ...(d.vistoEm === undefined ? {} : { visto_por_ultimo_em: d.vistoEm }),
      fora_do_cache: d.ausenteDesde === undefined && d.vistoEm === undefined,
    })),
    nomes_mudados: c.nomesMudados.map((n) => ({
      selo: n.selo,
      linha: n.linha,
      id: n.pessoa.id,
      nome_no_cadastro: n.pessoa.nome,
      nome_no_clickup: n.nomeNoClickUp,
    })),
    linhas_vazias: c.linhasVazias.map((l) => ({ ...l })),
    destinos_orfaos: orfaos,
    git: {
      sujo: c.git.sujo,
      a_frente: c.git.aFrente,
      atras: c.git.atras,
      ...(c.git.buscadoEm === undefined ? {} : { buscado_em: c.git.buscadoEm }),
      sem_remoto: c.git.semRemoto,
      ...(aviso === undefined ? {} : { aviso }),
    },
  };
}

/**
 * Destino cadastrado para template que não existe. A comparação é sem acento e
 * sem maiúscula, como a da resolução — senão a conferência acusaria órfão onde a
 * resolução casa, e as duas discordariam sobre o mesmo cadastro.
 */
function destinosOrfaos(
  ambiente: Ambiente,
  selo: string | undefined,
): { selo: string; template: string; destino: string }[] {
  const alvo = selo === undefined ? undefined : normalizar(selo);
  const cadastrados: { selo: string; template: string; destino: string }[] = [];

  for (const [slug, dados] of Object.entries(lerSelos(ambiente))) {
    if (alvo !== undefined && normalizar(slug) !== alvo && normalizar(dados.nome) !== alvo) continue;
    for (const [template, destino] of Object.entries(dados.destinos ?? {})) {
      cadastrados.push({ selo: slug, template, destino });
    }
  }

  // Sem nenhum destino cadastrado não há o que conferir, e o diretório de
  // templates **não é lido**. Isso não é micro-otimização: a conferência é da
  // deriva do CADASTRO, e ela não pode morrer porque `templates/` não existe —
  // era o que acontecia, e num cadastro sem destino nenhum.
  if (cadastrados.length === 0) return [];

  const existentes = new Set([...slugsDeTemplates(ambiente)].map(normalizar));
  return cadastrados.filter((d) => !existentes.has(normalizar(d.template)));
}

/**
 * Linha vazia **não** conta como fora de ordem: pode ser intencional (§4.3 diz
 * que a linha fica), e um alarme que soa sempre é um alarme que ninguém lê.
 */
function estaEmOrdem(c: Conferencia): boolean {
  return c.desaparecidos.length === 0 && c.nomesMudados.length === 0 && fraseDoGit(c.git) === undefined;
}

const dia = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');

/** O texto é o contrato (§3.4), e cada lista vem com a ação dela. */
export function comoTexto(s: Saida): string {
  const linhas: string[] = [
    s.em_ordem
      ? `Cadastro em ordem: ${s.pessoas_conferidas} atribuições conferidas contra ${s.membros_no_cache} membros.`
      : `${s.pessoas_conferidas} atribuições conferidas contra ${s.membros_no_cache} membros. Há o que ver:`,
    '',
  ];

  if (s.desaparecidos.length > 0) {
    linhas.push(`Ids que não estão mais no workspace (${s.desaparecidos.length}):`);
    for (const d of s.desaparecidos) {
      const quando = d.visto_por_ultimo_em
        ? `visto por último em ${dia(d.visto_por_ultimo_em)}`
        : 'nunca esteve no cache deste clone';
      linhas.push(`  ${d.selo}/${d.linha}: o id ${d.id} era ${d.nome}, ${quando}`);
    }
    linhas.push(
      '  → tire com `desatribuir_pessoa` (funciona para quem saiu). Enquanto estiver lá, `planejar` ' +
        'recusa: atribuição a id morto é ignorada em silêncio pela API.',
      '',
    );
  }

  if (s.nomes_mudados.length > 0) {
    linhas.push(`Nomes que mudaram no ClickUp (${s.nomes_mudados.length}):`);
    for (const n of s.nomes_mudados) {
      linhas.push(
        `  ${n.selo}/${n.linha}: id ${n.id} está como '${n.nome_no_cadastro}', hoje é '${n.nome_no_clickup}'`,
      );
    }
    linhas.push(
      '  → o id é a autoridade, então nada quebra; é só o cadastro ficando velho de leitura. ' +
        'Corrija com `desatribuir_pessoa` seguido de `atribuir_pessoa`.',
      '',
    );
  }

  if (s.linhas_vazias.length > 0) {
    linhas.push(
      `Linhas sem ninguém (${s.linhas_vazias.length}): ` +
        `${s.linhas_vazias.map((l) => `${l.selo}/${l.linha}`).join(', ')}`,
      '  → pode ser intencional: a linha fica, de propósito, para "sem responsável" não acontecer ' +
        'por acidente.',
      '',
    );
  }

  if (s.destinos_orfaos.length > 0) {
    linhas.push(`Destinos padrão de template que não existe (${s.destinos_orfaos.length}):`);
    for (const d of s.destinos_orfaos) {
      linhas.push(`  ${d.selo}: '${d.template}' → ${d.destino}, e não há template com esse slug`);
    }
    linhas.push(
      '  → o template foi renomeado ou removido. Enquanto estiver assim, o destino é ignorado e a ' +
        'resolução cai para o `space_padrao`: a lista nasce na raiz do space, não na pasta. ' +
        'Recadastre com `definir_destino_do_template` no slug de hoje.',
      '',
    );
  }

  if (s.git.aviso) linhas.push(`Git: ${s.git.aviso}.`, '');

  return linhas.join('\n').trimEnd();
}
