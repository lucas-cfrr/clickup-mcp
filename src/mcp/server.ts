import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { type ClienteClickUp, criarCliente } from '../core/clickup/client.ts';
import { ehErroEsperado } from '../core/erros.ts';
import { gitDosSelos } from '../core/selos/git.ts';
import { escopoDeEscrita, lerToken, raizDoRepo } from '../lib/config.ts';
import { bancoDoServidor } from '../lib/db.ts';
import { identificarHost } from '../lib/host.ts';
import { logger } from '../lib/logger.ts';
import { CAPACIDADES } from './capacidades.ts';
import { comoTexto as conferirComoTexto, conferir, SAIDA as SAIDA_CONFERIR } from './tools/conferir_selos.ts';
import {
  comoTexto as importarComoTexto,
  importar,
  SAIDA as SAIDA_IMPORTAR,
} from './tools/importar_equipes_csv.ts';
import { comoTexto as membrosComoTexto, membros, SAIDA as SAIDA_MEMBROS } from './tools/membros.ts';
import {
  deltas,
  lerSeloCompleto,
  listarSelos,
  SAIDA_DELTA,
  SAIDA_LER,
  SAIDA_LISTAR,
  textoDeLer,
  textoDeListar,
  textoDoDelta,
} from './tools/selos.ts';
import { comoTexto, meuAcesso, SAIDA as SAIDA_MEU_ACESSO } from './tools/meu_acesso.ts';

const VERSAO = '0.1.0';

export function criarServidor(): McpServer {
  const servidor = new McpServer({ name: 'clickup-mcp', version: VERSAO }, { capabilities: CAPACIDADES });

  // O nome e a descrição de cada ferramenta são lidos por modelos que não são o
  // Claude (§3.6): são interface, não estilo. Daí nome em pt-BR e descrição que
  // diz o que a ferramenta faz E o que ela não faz.
  servidor.registerTool(
    'meu_acesso',
    {
      title: 'Meu acesso',
      description:
        'Diz se há um token do ClickUp configurado, qual a impressão digital dele, em quais ' +
        'destinos a escrita é permitida e qual host está conectado. Nunca devolve o valor do ' +
        'token. Use antes de planejar ou aplicar, para saber se a escrita vai funcionar.',
      inputSchema: z.object({}),
      outputSchema: SAIDA_MEU_ACESSO,
    },
    async () => {
      const host = identificarHost(servidor.server.getClientVersion()?.name);
      const saida = meuAcesso(host);
      return { content: [{ type: 'text', text: comoTexto(saida) }], structuredContent: saida };
    },
  );

  servidor.registerTool(
    'membros',
    {
      title: 'Membros do workspace',
      description:
        'Lista as pessoas do workspace do ClickUp com id, nome e e-mail — é a fonte dos ids que o ' +
        'cadastro de selo guarda. Responde do cache local, sem tocar a API; passe `atualizar: true` ' +
        'para reler do ClickUp antes (custa uma requisição e não escreve nada). Use `procurar` para ' +
        'filtrar por parte do nome. Quem saiu do workspace não é apagado: aparece com ' +
        '`ausente_desde` quando `incluir_ausentes` é verdadeiro. Não cria, não altera e não apaga nada.',
      inputSchema: z.object({
        atualizar: z
          .boolean()
          .optional()
          .describe('Relê o workspace no ClickUp antes de responder. Uma requisição, nenhuma escrita.'),
        procurar: z
          .string()
          .optional()
          .describe('Filtra por parte do nome ou do e-mail, sem acento e sem maiúscula.'),
        incluir_ausentes: z
          .boolean()
          .optional()
          .describe('Inclui quem saiu do workspace, com a data em que foi visto por último.'),
      }),
      outputSchema: SAIDA_MEMBROS,
    },
    async (args) =>
      responder(async () => {
        const saida = await membros({
          db: bancoDoServidor(),
          cliente: clienteDoToken(),
          atualizar: args.atualizar ?? false,
          procurar: args.procurar,
          incluirAusentes: args.incluir_ausentes ?? false,
        });
        return { texto: membrosComoTexto(saida), estruturado: saida };
      }),
  );

  servidor.registerTool(
    'importar_equipes_csv',
    {
      title: 'Importar equipes.csv',
      description:
        'Carrega a grade de tarefas × executores a partir do `equipes.csv` do clickup-cli: resolve ' +
        'cada nome escrito na planilha contra os membros do workspace e grava id, nome e o rótulo ' +
        'de origem no cadastro de selo. É uma migração que se faz UMA vez. Por padrão só mostra o ' +
        'que faria, sem escrever nada; com `aplicar: true` escreve e termina em um commit (o `push` ' +
        'é da pessoa, nunca da ferramenta). Falha com a lista completa de nomes ambíguos ou não ' +
        'encontrados, antes de escrever qualquer coisa. Não toca no ClickUp.',
      inputSchema: z.object({
        caminho: z
          .string()
          .describe('Caminho do equipes.csv — por exemplo ../clickup-cli/templates/equipes.csv'),
        aplicar: z
          .boolean()
          .optional()
          .describe('Falso (padrão) só mostra a prévia. Verdadeiro escreve o cadastro e commita.'),
        coluna_chave: z
          .string()
          .optional()
          .describe("A coluna das funções no CSV. Padrão: a primeira ('Tarefas' no arquivo de hoje)."),
      }),
      outputSchema: SAIDA_IMPORTAR,
    },
    async (args) =>
      responder(async () => {
        const saida = importar({
          db: bancoDoServidor(),
          git: gitDosSelos(raizDoRepo()),
          caminhoDoCsv: args.caminho,
          aplicar: args.aplicar ?? false,
          colunaChave: args.coluna_chave,
        });
        return { texto: importarComoTexto(saida), estruturado: saida };
      }),
  );

  servidor.registerTool(
    'listar_selos',
    {
      title: 'Listar selos',
      description:
        'Lista os selos cadastrados com quantas linhas de tarefa e quantas pessoas cada um tem, e ' +
        'quais linhas estão sem ninguém. Lê o arquivo versionado em git, não o ClickUp. Use para ' +
        'saber qual selo passar para `planejar` ou para os deltas de grade.',
      inputSchema: z.object({}),
      outputSchema: SAIDA_LISTAR,
    },
    async () =>
      responder(async () => {
        const saida = listarSelos();
        return { texto: textoDeListar(saida), estruturado: saida };
      }),
  );

  servidor.registerTool(
    'ler_selo',
    {
      title: 'Ler um selo',
      description:
        'Mostra a grade de um selo inteiro: cada linha de tarefa com as pessoas, o id de cada uma e ' +
        'o rótulo de origem quando ele difere do nome de hoje no ClickUp. O selo é achado sem ' +
        'diferenciar acento e maiúscula. Lê o arquivo versionado em git, não o ClickUp.',
      inputSchema: z.object({
        selo: z.string().describe('O selo: logos, realpolitik, timeless, psicologia ou teste.'),
      }),
      outputSchema: SAIDA_LER,
    },
    async (args) =>
      responder(async () => {
        const saida = lerSeloCompleto(args.selo);
        return { texto: textoDeLer(saida), estruturado: saida };
      }),
  );

  servidor.registerTool(
    'conferir_selos',
    {
      title: 'Conferir os selos',
      description:
        'Reconfere todo id guardado no cadastro contra os membros do workspace e devolve três ' +
        'listas: ids que não estão mais lá, nomes que mudaram no ClickUp, e linhas sem ninguém. ' +
        'Avisa também quando o cadastro está modificado e não commitado, ou atrás do remoto. ' +
        'Responde do cache de membros, sem tocar a API; para conferir contra o workspace de agora, ' +
        'rode `membros` com `atualizar: true` primeiro. Não conserta nada — a correção é delta.',
      inputSchema: z.object({
        selo: z.string().optional().describe('Confere um selo só. Sem isto, confere todos.'),
      }),
      outputSchema: SAIDA_CONFERIR,
    },
    async (args) =>
      responder(async () => {
        const saida = conferir({
          db: bancoDoServidor(),
          git: gitDosSelos(raizDoRepo()),
          selo: args.selo,
        });
        return { texto: conferirComoTexto(saida), estruturado: saida };
      }),
  );

  // Os quatro deltas do §4.4. São quatro ferramentas pequenas em vez de uma
  // "atualizar selo" porque um modelo que recebe o objeto inteiro reenvia o que
  // ele ACHA que havia, e a linha que ele não conhecia some sem erro nenhum.
  const ALVO = {
    selo: z.string().describe('O selo, achado sem diferenciar acento e maiúscula.'),
    linha: z.string().describe('A linha de tarefa: Copy, Web, Design, Edicao, Postagem, Roteiro…'),
  };
  const ALVO_COM_PESSOA = {
    ...ALVO,
    pessoa: z.string().describe('Nome (mesmo parcial), rótulo guardado ou id do ClickUp.'),
  };

  const DELTAS = [
    {
      nome: 'adicionar_tarefa_ao_selo',
      title: 'Adicionar linha de tarefa ao selo',
      description:
        'Cria uma linha de tarefa no selo, vazia e sem ninguém atribuído. O nome da linha casa com ' +
        'o nome da tarefa por "contém" (`Copy` pega `Copy`, `Copywriting` e `Copy Combo`), por isso ' +
        'nome com menos de 3 caracteres é recusado. Termina em um commit; o `git push` é da pessoa. ' +
        'Pedir uma linha que já existe não é erro: nada muda.',
      entrada: z.object(ALVO),
      fn: deltas.adicionarTarefa,
    },
    {
      nome: 'remover_tarefa_do_selo',
      title: 'Remover linha de tarefa do selo',
      description:
        'Remove uma linha de tarefa do selo, com quem estiver nela. Quantas pessoas saíram com a ' +
        'linha vai na mensagem do commit. Termina em um commit; o `git push` é da pessoa. Para ' +
        'deixar a linha existindo mas sem ninguém, use `desatribuir_pessoa` — linha sem ninguém ' +
        'fica, de propósito.',
      entrada: z.object(ALVO),
      fn: deltas.removerTarefa,
    },
    {
      nome: 'atribuir_pessoa',
      title: 'Atribuir pessoa a uma linha do selo',
      description:
        'Põe uma pessoa numa linha de tarefa do selo. Aceita o nome (mesmo parcial: `Gabriela Leal` ' +
        'acha `Gabriela de Moraes Leal`) ou o id do ClickUp, e resolve contra o cache de membros — ' +
        'nome ambíguo falha na hora, dizendo as opções. Grava id, nome de hoje e o texto que você ' +
        'digitou como rótulo. Recusa quem não está mais no workspace, e recusa linha que não ' +
        'existe. Termina em um commit; o `git push` é da pessoa.',
      entrada: z.object(ALVO_COM_PESSOA),
      fn: deltas.atribuir,
    },
    {
      nome: 'desatribuir_pessoa',
      title: 'Tirar pessoa de uma linha do selo',
      description:
        'Tira uma pessoa de uma linha de tarefa do selo. Aceita o nome, o rótulo guardado ou o id. ' +
        'Funciona inclusive para quem já saiu do workspace — é o caso mais comum, e é o que ' +
        '`conferir_selos` manda corrigir. A linha continua existindo, vazia. Termina em um commit; ' +
        'o `git push` é da pessoa.',
      entrada: z.object(ALVO_COM_PESSOA),
      fn: deltas.desatribuir,
    },
  ] as const;

  for (const d of DELTAS) {
    servidor.registerTool(
      d.nome,
      {
        title: d.title,
        description: d.description,
        inputSchema: d.entrada,
        outputSchema: SAIDA_DELTA,
      },
      // O `as` existe porque as quatro entradas não têm a MESMA forma (duas
      // levam `pessoa`), e o laço vê a união dos dois esquemas.
      async (bruto: unknown) =>
        responder(async () => {
          const args = bruto as { selo: string; linha: string; pessoa?: string };
          const saida = d.fn(
            { db: bancoDoServidor(), git: gitDosSelos(raizDoRepo()) },
            args.selo,
            args.linha,
            args.pessoa ?? '',
          );
          return { texto: textoDoDelta(saida), estruturado: saida };
        }),
    );
  }

  return servidor;
}

/** O cliente do token desta máquina, ou `undefined` quando não há token (§2.3). */
function clienteDoToken(): ClienteClickUp | undefined {
  const token = lerToken();
  return token ? criarCliente({ token: token.valor }) : undefined;
}

/**
 * Erro esperado vira **resposta de ferramenta com `isError`**, não exceção de
 * protocolo: o modelo precisa LER a frase para consertar o cadastro, e um erro
 * JSON-RPC chega ao host como falha de chamada, que é onde a mensagem se perde.
 * Erro inesperado continua subindo — ele é bug, e bug não deve virar conselho.
 */
async function responder(
  fn: () => Promise<{ texto: string; estruturado: unknown }>,
): Promise<{ content: { type: 'text'; text: string }[]; structuredContent?: object; isError?: boolean }> {
  try {
    const r = await fn();
    return { content: [{ type: 'text', text: r.texto }], structuredContent: r.estruturado as object };
  } catch (erro) {
    if (!ehErroEsperado(erro)) throw erro;
    logger.warn({ frase: erro.message }, 'ferramenta recusou com erro esperado');
    return { content: [{ type: 'text', text: erro.frase }], isError: true };
  }
}

/**
 * As verificações de boot, que acontecem ANTES de o transporte conectar — é a
 * única janela em que `process.exit` é permitido (§2.2).
 *
 * O que é fatal e o que não é:
 *
 * - **arquivo de token com modo frouxo é FATAL** (§2.3). Não é aviso: o token
 *   vale para o workspace inteiro, não expira, e qualquer processo do mesmo
 *   usuário já o leu. Subir o servidor como se estivesse tudo bem é esconder um
 *   problema que não tem como ser consertado depois — por isso a recusa é aqui,
 *   e não quando a primeira escrita falhar.
 * - **ausência de token NÃO é fatal**: as ferramentas de leitura que não
 *   dependem do ClickUp continuam funcionando, e toda escrita recusa com a
 *   frase que diz onde pôr o token.
 * - **`CLICKUP_WRITE_SCOPE` malformado é FATAL**: allowlist que não parseia é
 *   allowlist que não protege, e a alternativa (cair no padrão silenciosamente)
 *   faria o produto escrever no space de testes achando que escreve em produção.
 *
 * A frase sai em `stderr`, que é onde o host mostra o log dele (§2.2) — e é com
 * ela que se descobre o problema, em vez de com um servidor que "não aparece".
 */
export function verificarBoot(): void {
  // Ordem importa: a allowlist primeiro, porque é a verificação que não depende
  // de haver token nenhum.
  const destinos = escopoDeEscrita();
  const token = lerToken();

  logger.info(
    {
      // O campo NÃO se chama `token`: `logger.redact` cobre esse nome e
      // trocaria até o literal 'presente' por '[redigido]', deixando o log
      // menos informativo sem proteger nada. A redação fica para onde o valor
      // poderia de fato aparecer.
      tem_token: token !== undefined,
      origem: token?.origem,
      escrita_em: destinos.map((d) => `${d.tipo}:${d.id}`),
    },
    token ? 'token encontrado' : 'sem token: só leitura que não depende do ClickUp',
  );
}

export function iniciar(): void {
  // `process.exit` só no caminho de erro fatal de boot, e ANTES de o transporte
  // conectar (§2.2). Depois disso, erro vira resposta JSON-RPC, não saída.
  try {
    verificarBoot();
    serveStdio(() => criarServidor(), {
      onerror: (erro) => logger.error({ erro: erro.message }, 'erro fora de banda no transporte'),
    });
    logger.info({ versao: VERSAO }, 'clickup-mcp no ar (stdio)');
  } catch (erro) {
    const frase = ehErroEsperado(erro) ? erro.frase : String(erro);
    logger.fatal({ frase }, 'não foi possível subir o servidor');
    process.exit(1);
  }
}
