/**
 * Os `resources` do §10.2 — e com a ressalva que o §3.6 impõe: **recurso é
 * bônus, nunca o caminho único.** Vários clientes só consomem `tools`, então
 * cada um destes tem uma ferramenta equivalente, dita no próprio texto.
 *
 * E a regra que decide o formato: **agregar no servidor, sempre.** Um modelo não
 * precisa de 124 linhas de `execucao_itens`; precisa de
 * `{execucoes: 5, tarefas: 612, requisicoes: 648, falhas: 0}`. Devolver linha
 * crua gasta contexto, piora a resposta e, acima do teto de §3.1, impede o app
 * de hidratar.
 *
 * Confirmado em 26/10/2026: o `ResourceTemplate` **existe** no
 * `@modelcontextprotocol/server` 2.3.1 — a ressalva do §10.2 e do §9.2 sobre o
 * suporte a *resource templates* está respondida.
 */
import type { DatabaseSync } from 'node:sqlite';
import { type McpServer, ResourceTemplate } from '@modelcontextprotocol/server';
import type { Ambiente } from '../core/ambiente.ts';
import { lerTemplate, slugsDeTemplates } from '../core/template/arquivo.ts';
import { listarSelos } from './tools/selos.ts';

export const ESQUEMA = 'clickup-mcp';

export function registrarRecursos(servidor: McpServer, ambiente: Ambiente, banco: () => DatabaseSync): void {
  servidor.registerResource(
    'selos',
    `${ESQUEMA}://selos`,
    {
      title: 'Grade dos selos',
      description:
        'A grade de tarefas × executores de todos os selos, agregada: quantas linhas, quantas ' +
        'pessoas e quais linhas estão sem ninguém. Equivalente à ferramenta `listar_selos`.',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        { uri: uri.href, mimeType: 'application/json', text: JSON.stringify(listarSelos(ambiente), null, 2) },
      ],
    }),
  );

  servidor.registerResource(
    'template',
    new ResourceTemplate(`${ESQUEMA}://templates/{slug}`, {
      list: async () => ({
        resources: slugsDeTemplates(ambiente).map((slug) => ({
          uri: `${ESQUEMA}://templates/${slug}`,
          name: slug,
          mimeType: 'text/yaml',
        })),
      }),
    }),
    {
      title: 'Template de lista',
      description:
        'O YAML de um template, como está no arquivo — com o comentário de uso, que é onde está ' +
        'escrito para que ele serve. Equivalente à ferramenta `ler_template`.',
      mimeType: 'text/yaml',
    },
    async (uri, variaveis) => {
      const slug = String(Array.isArray(variaveis['slug']) ? variaveis['slug'][0] : variaveis['slug']);
      const t = lerTemplate(ambiente, slug);
      return { contents: [{ uri: uri.href, mimeType: 'text/yaml', text: t.texto }] };
    },
  );

  servidor.registerResource(
    'execucoes',
    new ResourceTemplate(`${ESQUEMA}://execucoes/{mes}`, {
      list: async () => {
        const meses = banco()
          .prepare('SELECT DISTINCT substr(criada_em, 1, 7) AS mes FROM execucoes ORDER BY mes DESC LIMIT 24')
          .all() as unknown as { mes: string }[];
        return {
          resources: meses.map((m) => ({
            uri: `${ESQUEMA}://execucoes/${m.mes}`,
            name: m.mes,
            mimeType: 'application/json',
          })),
        };
      },
    }),
    {
      title: 'Execuções de um mês',
      description:
        'O AGREGADO das execuções de um mês (AAAA-MM): quantas execuções, quantas escritas, quantas ' +
        'requisições e quantas falhas. Linha crua não sai daqui de propósito. A ferramenta ' +
        'equivalente é `minhas_execucoes`, e `status_execucao` detalha uma.',
      mimeType: 'application/json',
    },
    async (uri, variaveis) => {
      const mes = String(Array.isArray(variaveis['mes']) ? variaveis['mes'][0] : variaveis['mes']);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(agregadoDoMes(banco(), mes), null, 2),
          },
        ],
      };
    },
  );
}

export interface AgregadoDoMes {
  readonly mes: string;
  readonly execucoes: number;
  readonly concluidas: number;
  readonly parciais: number;
  readonly escritas: number;
  readonly requisicoes: number;
  readonly falhas: number;
  readonly incertas: number;
  readonly templates: readonly string[];
}

export function agregadoDoMes(db: DatabaseSync, mes: string): AgregadoDoMes {
  const prefixo = `${mes}%`;
  const linha = db
    .prepare(
      `SELECT COUNT(*) AS execucoes,
              SUM(CASE WHEN status = 'concluida' THEN 1 ELSE 0 END) AS concluidas,
              SUM(CASE WHEN status = 'parcial' THEN 1 ELSE 0 END) AS parciais,
              COALESCE(SUM(requisicoes), 0) AS requisicoes
         FROM execucoes WHERE criada_em LIKE ?`,
    )
    .get(prefixo) as unknown as {
    execucoes: number;
    concluidas: number | null;
    parciais: number | null;
    requisicoes: number;
  };

  const itens = db
    .prepare(
      `SELECT estado, COUNT(*) AS n FROM execucao_itens
        WHERE execucao_id IN (SELECT id FROM execucoes WHERE criada_em LIKE ?)
        GROUP BY estado`,
    )
    .all(prefixo) as unknown as { estado: string; n: number }[];
  const por = (estado: string) => itens.find((i) => i.estado === estado)?.n ?? 0;

  const templates = (
    db
      .prepare('SELECT DISTINCT template FROM execucoes WHERE criada_em LIKE ? ORDER BY template')
      .all(prefixo) as unknown as { template: string }[]
  ).map((t) => t.template);

  return {
    mes,
    execucoes: linha.execucoes,
    concluidas: linha.concluidas ?? 0,
    parciais: linha.parciais ?? 0,
    escritas: por('ok'),
    requisicoes: linha.requisicoes,
    falhas: por('erro'),
    incertas: por('incerto'),
    templates,
  };
}
