/**
 * Porte 1:1 do `assignments.py` (tarefa 1.5 do plano): a normalização fica num
 * arquivo próprio porque três lugares dependem da MESMA normalização, e divergir
 * entre eles é o jeito silencioso de o cadastro deixar de casar: achar o selo
 * sem diferenciar acento e maiúscula (§4.3), casar a linha da grade com o nome
 * da tarefa (§4.3) e resolver nome de pessoa contra os membros (§4.2).
 */
import { ErroDeValidacao } from '../erros.ts';

/** Sem acento, sem maiúscula, sem espaço nas pontas. `Edição` → `edicao`. */
export function normalizar(texto: string): string {
  return texto.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

/**
 * Como uma célula do CSV se parte em pessoas: `A e B`, `A, B`, `A; B`, `A / B`.
 * É o `SPLIT_NAMES` do `assignments.py`, e o ` e ` é o que o cadastro de hoje
 * usa de verdade (`Gabriela Leal e Gabriel Ribeiro`).
 */
const SEPARADOR_DE_NOMES = /\s*(?:,|;|\/|\s+e\s+)\s*/;

export function dividirNomes(celula: string): readonly string[] {
  return celula
    .split(SEPARADOR_DE_NOMES)
    .map((n) => n.trim())
    .filter(Boolean);
}

function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Porte do `_name_pattern`: cada palavra como **início de palavra**, em ordem,
 * com qualquer coisa entre elas. `Gabriela Leal` casa com
 * `Gabriela de Moraes Leal` e tolera nome incompleto (`Morae` ~ `Moraes`), mas
 * `Ana` **não** casa com `Mariana` — é o `\b` que compra isso, e é a diferença
 * entre resolver 20 células sozinho e atribuir tarefa para a pessoa errada.
 */
export function padraoDeNome(nome: string): RegExp {
  const palavras = normalizar(nome).split(/\s+/).filter(Boolean).map(escaparRegex);
  return new RegExp(`\\b${palavras.join('.*\\b')}`);
}

/** O mínimo que `resolverUsuarios` precisa saber de um membro. */
export interface CandidatoAMembro {
  readonly id: number;
  readonly username: string;
  readonly email?: string | undefined;
}

export interface NomeResolvido<M extends CandidatoAMembro> {
  /** O texto do cadastro de origem — vira o `rotulo` do §4.2 (▲1). */
  readonly rotulo: string;
  readonly membro: M;
}

/**
 * Porte do `resolve_users`: igualdade exata (sem acento e sem maiúscula) tem
 * **prioridade**; senão, palavras em ordem no `username`/`email`.
 *
 * Duas coisas que não são detalhe. A prioridade do exato é o que faz `Emily`
 * resolver para `Emily Lima` mesmo havendo `Emily Lima Souza` no workspace. E a
 * falha é **agregada**: todos os nomes problemáticos de uma vez, porque isto roda
 * sobre 20 células e descobrir um erro por rodada é o que faz um cadastro de
 * cinco minutos levar uma hora.
 */
export function resolverUsuarios<M extends CandidatoAMembro>(
  membros: readonly M[],
  nomes: readonly string[],
): readonly NomeResolvido<M>[] {
  const resolvidos: NomeResolvido<M>[] = [];
  const problemas: string[] = [];

  for (const nome of nomes) {
    const alvo = normalizar(nome);
    const padrao = padraoDeNome(nome);

    const exatos = membros.filter((m) => normalizar(m.username) === alvo);
    const candidatos =
      exatos.length > 0
        ? exatos
        : membros.filter((m) => padrao.test(normalizar(`${m.username} ${m.email ?? ''}`)));

    if (candidatos.length === 1) {
      resolvidos.push({ rotulo: nome, membro: candidatos[0] as M });
    } else if (candidatos.length === 0) {
      problemas.push(`'${nome}': nenhum membro do workspace encontrado`);
    } else {
      const opcoes = candidatos.map((m) => m.username || m.email).join(', ');
      problemas.push(`'${nome}': ambíguo (${opcoes})`);
    }
  }

  if (problemas.length > 0) {
    throw new ErroDeValidacao(
      'não foi possível resolver responsáveis:',
      problemas,
      'Use a ferramenta `membros` com `procurar` para ver como a pessoa está escrita no ClickUp. ' +
        'O cadastro guarda o id, então o nome só precisa resolver uma vez.',
    );
  }
  return resolvidos;
}
