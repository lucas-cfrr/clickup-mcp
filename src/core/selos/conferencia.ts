/**
 * Tarefa 1.7: a deriva do cadastro, que é o preço de guardar id (§4.3).
 *
 * Pessoa sai do workspace e a célula aponta para um id morto. Sem tratamento isso
 * vira erro na criação da tarefa ou — pior — **atribuição silenciosamente
 * ignorada pela API**, que é uma tarefa sem responsável que ninguém notou. Daí a
 * conferência existir **antes** de qualquer escrita.
 *
 * As três listas do §4.3 saem separadas de propósito, porque a ação é diferente
 * em cada uma: id que desapareceu se tira (`desatribuir_pessoa`), nome que mudou
 * se atualiza, e linha vazia pode ser intencional. Uma lista só obrigaria quem lê
 * a reclassificar à mão.
 *
 * A quarta saída não é deriva de ClickUp, é de git: **cadastro sujo ou atrás do
 * remoto**. Está aqui pela mesma razão que as outras — problema de cadastro deve
 * aparecer antes de virar problema de criação (§4.1).
 */
import type { Ambiente } from '../ambiente.ts';
import { ErroEsperado } from '../erros.ts';
import { lerSelos } from './arquivo.ts';
import type { MembroDoCache } from './deltas.ts';
import type { EstadoDoRemoto, GitSelos } from './git.ts';
import { acharSelo, type Pessoa } from './schema.ts';

export interface PessoaNaGrade {
  readonly selo: string;
  readonly linha: string;
  readonly pessoa: Pessoa;
}

export interface Desaparecido extends PessoaNaGrade {
  /** `undefined` = o id não está no cache de jeito nenhum. */
  readonly ausenteDesde: string | undefined;
  readonly vistoEm: string | undefined;
}

export interface NomeMudado extends PessoaNaGrade {
  readonly nomeNoClickUp: string;
}

export interface EstadoDoCadastroNoGit extends EstadoDoRemoto {
  readonly sujo: boolean;
}

export interface Conferencia {
  /** Ids que não estão mais entre os membros de hoje. */
  readonly desaparecidos: readonly Desaparecido[];
  /** O `nome` guardado difere do `username` atual. */
  readonly nomesMudados: readonly NomeMudado[];
  readonly linhasVazias: readonly { readonly selo: string; readonly linha: string }[];
  readonly git: EstadoDoCadastroNoGit;
  readonly pessoasConferidas: number;
  readonly membrosNoCache: number;
}

export function conferirSelos(opcoes: {
  readonly ambiente: Ambiente;
  readonly membros: readonly MembroDoCache[];
  readonly git: GitSelos;
  /** Confere um selo só. Sem isto, confere todos. */
  readonly selo?: string | undefined;
}): Conferencia {
  if (opcoes.membros.length === 0) {
    // Sem isto, um cache vazio reportaria o cadastro INTEIRO como desaparecido —
    // um alarme falso que faria alguém desatribuir 31 pessoas de verdade.
    throw new ErroEsperado(
      'o cache de membros está vazio, e sem ele toda pessoa do cadastro pareceria ter desaparecido.',
      'Chame `membros` com `atualizar: true` primeiro — é uma requisição e nenhuma escrita.',
    );
  }

  const selos = lerSelos(opcoes.ambiente);

  // O selo pedido é achado como em todo o resto do produto: por slug ou por
  // nome, sem diferenciar acento e maiúscula (§4.3). Comparar com a chave do
  // arquivo fazia `conferir_selos(selo: 'Logos')` — a mesma grafia que o
  // `planejar` aceita — conferir ZERO pessoa e responder `em_ordem: true`: um
  // "está tudo certo" falso, na única ferramenta que existe para avisar de
  // deriva. E selo que não existe agora RECUSA dizendo quais existem, em vez de
  // devolver um relatório vazio que parece cadastro limpo.
  const pedido = opcoes.selo === undefined ? undefined : acharSelo(selos, opcoes.selo);
  if (opcoes.selo !== undefined && pedido === undefined) {
    throw new ErroEsperado(
      `não existe selo '${opcoes.selo}' no cadastro.`,
      `Os selos cadastrados são: ${Object.keys(selos).join(', ')}. (Também vale o nome: ` +
        `${Object.values(selos)
          .map((x) => x.nome)
          .join(', ')}.)`,
    );
  }

  const porId = new Map(opcoes.membros.map((m) => [m.id, m] as const));

  const desaparecidos: Desaparecido[] = [];
  const nomesMudados: NomeMudado[] = [];
  const linhasVazias: { selo: string; linha: string }[] = [];
  let pessoasConferidas = 0;

  for (const [slug, selo] of Object.entries(selos)) {
    if (pedido !== undefined && slug !== pedido.slug) continue;

    for (const [linha, pessoas] of Object.entries(selo.grade)) {
      if (pessoas.length === 0) linhasVazias.push({ selo: slug, linha });

      for (const pessoa of pessoas) {
        pessoasConferidas += 1;
        const membro = porId.get(pessoa.id);

        if (membro === undefined || membro.ausenteDesde !== undefined) {
          desaparecidos.push({
            selo: slug,
            linha,
            pessoa,
            ausenteDesde: membro?.ausenteDesde,
            vistoEm: membro?.vistoEm,
          });
          continue;
        }

        // Nome mudado só vale para quem ESTÁ no workspace: para quem saiu, o
        // nome de ontem é a informação útil, não um problema a consertar.
        if (membro.username !== pessoa.nome) {
          nomesMudados.push({ selo: slug, linha, pessoa, nomeNoClickUp: membro.username });
        }
      }
    }
  }

  return {
    desaparecidos,
    nomesMudados,
    linhasVazias,
    git: { ...opcoes.git.atrasDoRemoto(), sujo: opcoes.git.estaSujo() },
    pessoasConferidas,
    membrosNoCache: opcoes.membros.length,
  };
}

/**
 * A frase sobre o git. Separada porque ela aparece em dois lugares — aqui e nos
 * deltas — e dizer "atrás do remoto" sem dizer **de quando** é a parte que
 * engana: a leitura não dá `fetch` (▲5), então o número é o da última busca.
 */
export function fraseDoGit(g: EstadoDoCadastroNoGit): string | undefined {
  const partes: string[] = [];
  if (g.sujo) {
    partes.push('o cadastro está modificado e não commitado — enquanto estiver assim, os deltas recusam');
  }
  if (g.aFrente > 0) {
    partes.push(
      `há ${g.aFrente} commit(s) local(is) que ninguém mais tem: a grade só é a mesma para todos ` +
        'depois do seu `git push`',
    );
  }
  if (g.atras > 0) {
    const quando = g.buscadoEm ? ` (pela busca de ${g.buscadoEm.slice(0, 10)})` : '';
    partes.push(`o remoto tem ${g.atras} commit(s) que este clone não tem${quando}: falta um \`git pull\``);
  }
  if (g.semRemoto) partes.push('esta branch não rastreia remoto nenhum');
  return partes.length > 0 ? partes.join('; ') : undefined;
}
