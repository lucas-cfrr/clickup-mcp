import { z } from 'zod';
import type { DatabaseSync } from 'node:sqlite';
import type { ClienteClickUp } from '../../core/clickup/client.ts';
import {
  atualizarCacheDeMembros,
  descreverMembro,
  lerCacheDeMembros,
  type Membro,
  type ResumoDaAtualizacao,
} from '../../core/clickup/membros.ts';
import { ErroEsperado } from '../../core/erros.ts';
import { normalizar } from '../../core/selos/nomes.ts';
import { ONDE_POR_O_TOKEN } from '../../lib/config.ts';

export const SAIDA = z.object({
  total: z.number(),
  atualizado: z.boolean(),
  membros: z.array(
    z.object({
      id: z.number(),
      nome: z.string(),
      email: z.string().optional(),
      ausente_desde: z.string().optional(),
    }),
  ),
  workspaces: z.array(z.object({ id: z.string(), nome: z.string(), membros: z.number() })).optional(),
  atualizacao: z
    .object({
      novos: z.number(),
      sairam: z.array(z.string()),
      voltaram: z.number(),
      convites_pendentes: z.number(),
      requisicoes: z.number(),
    })
    .optional(),
  aviso: z.string().optional(),
});

export type Saida = z.infer<typeof SAIDA>;

/**
 * Os membros do workspace, do **cache** (§4.3). `atualizar: true` relê o
 * `GET /team` antes — uma requisição, nenhuma escrita.
 *
 * Por que o padrão é não atualizar: esta ferramenta é o que o cadastro consulta
 * para resolver nome, e rede no caminho de leitura disputa o balde com a criação
 * das tarefas. O cache envelhece de um jeito visível (`conferir_selos` avisa), e
 * isso é melhor que uma ferramenta de listar que gasta ficha a cada chamada.
 */
export async function membros(opcoes: {
  readonly db: DatabaseSync;
  readonly cliente?: ClienteClickUp | undefined;
  readonly atualizar?: boolean;
  readonly procurar?: string | undefined;
  readonly incluirAusentes?: boolean;
  readonly quando?: string;
}): Promise<Saida> {
  let resumo: ResumoDaAtualizacao | undefined;

  if (opcoes.atualizar) {
    if (!opcoes.cliente) {
      throw new ErroEsperado('para atualizar a lista de membros é preciso um token.', ONDE_POR_O_TOKEN);
    }
    // `undefined` cai no default da função, que é o relógio de verdade; a suíte
    // passa a data para o teste não depender do dia em que roda.
    resumo = await atualizarCacheDeMembros(opcoes.db, opcoes.cliente, opcoes.quando);
  }

  const incluirAusentes = opcoes.incluirAusentes ?? false;
  let lista = lerCacheDeMembros(opcoes.db, { incluirAusentes });

  const procurado = opcoes.procurar?.trim();
  if (procurado) {
    const alvo = normalizar(procurado);
    lista = lista.filter(
      (m) => normalizar(m.username).includes(alvo) || normalizar(m.email ?? '').includes(alvo),
    );
  }

  return {
    total: lista.length,
    atualizado: resumo !== undefined,
    membros: lista.map(comoLinha),
    ...(resumo
      ? {
          workspaces: resumo.workspaces.map((w) => ({ ...w })),
          atualizacao: {
            novos: resumo.novos,
            sairam: resumo.sairam.map(descreverMembro),
            voltaram: resumo.voltaram,
            convites_pendentes: resumo.convitesPendentes,
            requisicoes: resumo.requisicoes,
          },
        }
      : {}),
    ...(resumo === undefined && lista.length === 0
      ? {
          aviso:
            'O cache de membros está vazio. Chame esta ferramenta com `atualizar: true` para ' +
            'carregá-lo do ClickUp — é uma requisição e nenhuma escrita.',
        }
      : {}),
  };
}

function comoLinha(m: Membro): Saida['membros'][number] {
  return {
    id: m.id,
    nome: m.username,
    ...(m.email === undefined ? {} : { email: m.email }),
    ...(m.ausenteDesde === undefined ? {} : { ausente_desde: m.ausenteDesde }),
  };
}

/** O texto é o contrato (§3.4). */
export function comoTexto(s: Saida): string {
  const linhas: string[] = [];

  if (s.atualizado && s.workspaces) {
    const quais = s.workspaces.map((w) => `${w.nome} (${w.membros} membros)`).join(', ');
    linhas.push(`Lista relida do ClickUp: ${quais}.`);
    if (s.atualizacao) {
      const a = s.atualizacao;
      const partes = [`${a.novos} novo(s)`, `${a.voltaram} de volta`, `${a.sairam.length} ausente(s)`];
      linhas.push(`Mudanças: ${partes.join(', ')} — em ${a.requisicoes} requisição(ões).`);
      for (const frase of a.sairam) linhas.push(`  saiu: ${frase}`);
      if (a.convites_pendentes > 0) {
        linhas.push(
          `  ${a.convites_pendentes} convite(s) pendente(s) ficaram fora: sem nome no ClickUp, ` +
            'não dá para atribuir tarefa a quem ainda não aceitou.',
        );
      }
    }
    linhas.push('');
  }

  linhas.push(`${s.total} membro(s):`);
  for (const m of s.membros) {
    const ausente = m.ausente_desde ? `, ausente desde ${m.ausente_desde.slice(0, 10)}` : '';
    linhas.push(`  ${m.id}  ${m.nome}${m.email ? ` <${m.email}>` : ''}${ausente}`);
  }
  if (s.aviso) linhas.push('', s.aviso);
  return linhas.join('\n');
}
