/*
 * O lado servidor dos MCP Apps: o registro dos recursos `ui://` e o diagnóstico.
 *
 * Três coisas que não são opcionais e que estão aqui para não se espalharem
 * (§3.2 do escopo):
 *
 *   1. **`registerAppResource`**, não `registerResource`. O helper do `ext-apps`
 *      é o que põe o `RESOURCE_MIME_TYPE` (`text/html;profile=mcp-app`) e
 *      normaliza o metadado de UI para o formato de cada host — montar o `_meta`
 *      à mão é a razão pela qual o §3.6 manda usar o helper.
 *   2. **Sem `ui.domain`.** Ele não existe para servidor local stdio ("local
 *      connectors have no URL to hash") e a doc oficial manda remover o campo.
 *      Como não há origem estável, o app também não faz `fetch` para nada — o
 *      que ele precisa chega por `ontoolresult` e `callServerTool`.
 *   3. **Sem `_meta.ui.csp`.** O iframe nasce deny-by-default e é assim que fica:
 *      o HTML é de arquivo único, com script e CSS embutidos. Declarar domínio
 *      aqui seria abrir a CSP para uma origem que não existe.
 *
 * A capacidade da extensão é declarada em `capacidades.ts`, incondicionalmente e
 * desde a fase 0 — é negociada, e servidor que não declara é a causa-raiz
 * conhecida de "a chamada aparece e o app não".
 */
import { readFileSync } from 'node:fs';
import type { McpServer } from '@modelcontextprotocol/server';
import { registerAppResource, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { ErroEsperado } from '../core/erros.ts';

export interface App {
  /** O nome da view, que é também o nome do `.html` em `apps/`. */
  readonly nome: string;
  /** O `ui://` que a ferramenta aponta no `_meta.ui.resourceUri`. */
  readonly uri: string;
  readonly titulo: string;
  readonly descricao: string;
}

/**
 * Os apps deste servidor.
 *
 * A lista é declarada aqui e **conferida nas duas direções** por
 * tests/apps.test.ts: todo app desta tabela tem `apps/<nome>.html`, e todo
 * `apps/*.html` está nesta tabela. Lista errada é pior que lista nenhuma —
 * mesmo motivo do `check:copias`.
 */
export const APPS: readonly App[] = [
  {
    nome: 'plano',
    uri: 'ui://clickup-mcp/plano.html',
    titulo: 'Plano de um template',
    descricao:
      'A revisão do que o `planejar` montou: o custo em requisições, a árvore com datas e ' +
      'responsáveis, qual linha do selo casou com qual tarefa, a origem de cada variável, e o botão ' +
      'que aplica com o `plan_hash` revisado.',
  },
  {
    nome: 'avulso',
    uri: 'ui://clickup-mcp/avulso.html',
    titulo: 'Tarefa avulsa',
    descricao:
      'A tarefa avulsa esquematizada (fase 4c): o custo em requisições, a mãe com as subtarefas, o ' +
      'vencimento de cada uma — com a marca de "derivado" quando a mãe herda o da última filha —, ' +
      'qual linha do selo casou com qual tarefa, as que ficaram sem responsável, e o botão que cria ' +
      'com o `plan_hash` revisado. É view própria porque a saída do avulso não tem template, ' +
      'variáveis nem statuses: a do `planejar` montaria a partir de campo que não existe.',
  },
  {
    nome: 'status',
    uri: 'ui://clickup-mcp/status.html',
    titulo: 'Status das tarefas',
    descricao:
      'O que está vencido, o que vence nesta semana e quantas estão em aberto nos spaces de selo, ' +
      'com os dois gráficos por pessoa (tarefas e vencidas) e as tarefas sem responsável ao lado. ' +
      'Chip de selo, chip de pessoa e seletor de janela são filtros locais: nenhum deles gasta ' +
      'requisição depois da resposta inicial.',
  },
  {
    nome: 'andaime',
    uri: 'ui://clickup-mcp/andaime.html',
    titulo: 'Andaime (diagnóstico)',
    descricao:
      'A view de diagnóstico da fase 4: diz se o handshake fechou, se o resultado de ferramenta ' +
      'chegou ao app e se a volta pelo `callServerTool` funciona. Não lê o ClickUp.',
  },
];

/**
 * O `ui://` de uma view, pelo nome — é o que vai no `_meta.ui.resourceUri` da
 * ferramenta. Existe para que o `server.ts` não repita a string: `resourceUri`
 * que não casa com o `uri` do recurso registrado é app que não abre, e a falha
 * é silenciosa.
 */
export function uriDoApp(nome: string): string {
  const app = APPS.find((candidato) => candidato.nome === nome);
  if (app === undefined) throw new ErroEsperado(`não há app chamado \`${nome}\` neste servidor`);
  return app.uri;
}

/**
 * O HTML construído de uma view.
 *
 * `dist/apps/` é o destino do `pnpm build:apps`, e a resolução funciona tanto
 * rodando de `src/mcp/` (teste, `node --experimental-strip-types`) quanto de
 * `dist/mcp/` (o que o `bin` executa): os dois estão dois níveis abaixo da raiz
 * do repo. É por isso que o caminho sobe dois e desce em `dist/apps/`, em vez de
 * tentar adivinhar qual dos dois é.
 *
 * A leitura é por chamada, de propósito: `resources/read` é raro (uma vez por
 * abertura de app) e cachear o HTML em memória faria `pnpm build:apps` precisar
 * de reinício do servidor para valer.
 */
export function htmlDoApp(nome: string): string {
  const caminho = new URL(`../../dist/apps/${nome}.html`, import.meta.url);
  try {
    return readFileSync(caminho, 'utf8');
  } catch {
    throw new ErroEsperado(
      `O app \`${nome}\` não foi construído: falta \`dist/apps/${nome}.html\`.`,
      'Rode `pnpm build:apps` (ou `pnpm build`, que faz os dois) e abra a dash de novo.',
    );
  }
}

/** Registra um recurso `ui://` por app. Chamado uma vez, na criação do servidor. */
export function registrarApps(servidor: McpServer): void {
  for (const app of APPS) {
    registerAppResource(servidor, app.titulo, app.uri, { description: app.descricao }, async () => ({
      contents: [{ uri: app.uri, mimeType: RESOURCE_MIME_TYPE, text: htmlDoApp(app.nome) }],
    }));
  }
}

export interface Diagnostico {
  readonly host: string;
  readonly extensao_de_ui: boolean;
  readonly mime: string;
  readonly apps: readonly { readonly nome: string; readonly uri: string; readonly bytes: number }[];
}

/**
 * O diagnóstico que o andaime mostra — e que responde, em texto, a pergunta que
 * custa uma tarde quando o app não renderiza: **o host declarou a extensão?**
 *
 * `extensao_de_ui` falso com app que não aparece é host sem suporte (o Claude
 * Code, por exemplo, não renderiza app nenhum); verdadeiro com app que não
 * aparece é problema nosso, e aí o `bytes` diz se o HTML foi construído.
 */
export function diagnostico(opcoes: { readonly host: string; readonly extensaoDeUi: boolean }): Diagnostico {
  return {
    host: opcoes.host,
    extensao_de_ui: opcoes.extensaoDeUi,
    mime: RESOURCE_MIME_TYPE,
    apps: APPS.map((app) => ({
      nome: app.nome,
      uri: app.uri,
      bytes: Buffer.byteLength(htmlDoApp(app.nome), 'utf8'),
    })),
  };
}
