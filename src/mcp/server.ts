import { McpServer } from '@modelcontextprotocol/server';
import { getUiCapability, registerAppTool } from '@modelcontextprotocol/ext-apps/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import type { Ambiente } from '../core/ambiente.ts';
import { criarBalde } from '../core/clickup/balde.ts';
import { type ClienteClickUp, criarCliente } from '../core/clickup/client.ts';
import { ehErroEsperado } from '../core/erros.ts';
import { gitDosSelos } from '../core/selos/git.ts';
import { lerToken, resolverAmbiente } from '../lib/config.ts';
import { impressaoDigital } from '../lib/fingerprint.ts';
import { bancoDoServidor } from '../lib/db.ts';
import { identificarHost } from '../lib/host.ts';
import { logger } from '../lib/logger.ts';
import { backupNoBoot, manutencao, registrarChamada } from '../core/manutencao.ts';
import {
  comoSaida as manutencaoComoSaida,
  comoTexto as textoDeManutencao,
  SAIDA as SAIDA_MANUTENCAO,
} from './tools/manutencao.ts';
import { registrarRecursos } from './recursos.ts';
import { registrarApps, uriDoApp } from './apps.ts';
import {
  comoTexto as diagnosticoComoTexto,
  diagnostico,
  SAIDA as SAIDA_DIAGNOSTICO,
} from './tools/diagnostico_de_app.ts';
import { CAPACIDADES } from './capacidades.ts';
import {
  aplicar,
  type Contexto,
  minhasExecucoes,
  retomar,
  SAIDA_APLICAR,
  SAIDA_MINHAS,
  SAIDA_RETOMAR,
  SAIDA_STATUS,
  statusExecucao,
  textoDeAplicar,
  textoDeMinhas,
  textoDeRetomar,
  textoDeStatus,
} from './tools/aplicar.ts';
import { ESPERA_MAXIMA_S, ESPERA_PADRAO_S } from '../core/execucoes-ativas.ts';
import { arvore, comoTexto as arvoreComoTexto, SAIDA as SAIDA_ARVORE } from './tools/arvore.ts';
import { comoTexto as conferirComoTexto, conferir, SAIDA as SAIDA_CONFERIR } from './tools/conferir_selos.ts';
import {
  comoTexto as importarComoTexto,
  importar,
  SAIDA as SAIDA_IMPORTAR,
} from './tools/importar_equipes_csv.ts';
import { comoTexto as membrosComoTexto, membros, SAIDA as SAIDA_MEMBROS } from './tools/membros.ts';
import {
  lerTemplateCompleto,
  listarTemplates,
  planejar,
  SAIDA_LER as SAIDA_LER_TEMPLATE,
  SAIDA_LISTAR as SAIDA_LISTAR_TEMPLATES,
  SAIDA_PLANEJAR,
  SAIDA_VALIDAR,
  textoDeLerTemplate,
  textoDeListarTemplates,
  textoDePlanejar,
  textoDeValidar,
  validarTemplate,
} from './tools/templates.ts';
import {
  definirDestino,
  definirSpace,
  deltas,
  lerSeloCompleto,
  listarSelos,
  SAIDA_DELTA,
  SAIDA_DESTINO,
  SAIDA_LER,
  SAIDA_LISTAR,
  SAIDA_SPACE,
  textoDeLer,
  textoDeListar,
  textoDoDelta,
  textoDoDestino,
  textoDoSpace,
} from './tools/selos.ts';
import {
  comoTexto as textoDeStatusDeTarefas,
  consultarStatus,
  SAIDA as SAIDA_STATUS_DE_TAREFAS,
} from './tools/consultar_status.ts';
import { comoTexto, meuAcesso, SAIDA as SAIDA_MEU_ACESSO } from './tools/meu_acesso.ts';
import {
  comoTexto as avulsoComoTexto,
  ENTRADA_AVULSO,
  planejarAvulso,
  SAIDA_PLANEJAR_AVULSO,
} from './tools/avulso.ts';
import {
  cobranca,
  comoTexto as cobrancaComoTexto,
  ENTRADA_COBRANCA,
  ENTRADA_COBRAR,
  SAIDA_PLANEJAR_COBRANCA,
} from './tools/cobranca.ts';

const VERSAO = '0.1.0';

export function criarServidor(ambiente: Ambiente): McpServer {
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
      const saida = meuAcesso(ambiente, host);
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
      responder('membros', async () => {
        const saida = await membros({
          db: bancoDoServidor(),
          cliente: clienteDoToken(ambiente),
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
      responder('importar_equipes_csv', async () => {
        const saida = importar({
          ambiente,
          db: bancoDoServidor(),
          git: gitDosSelos(ambiente),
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
      responder('listar_selos', async () => {
        const saida = listarSelos(ambiente);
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
      responder('ler_selo', async () => {
        const saida = lerSeloCompleto(ambiente, args.selo);
        return { texto: textoDeLer(saida), estruturado: saida };
      }),
  );

  servidor.registerTool(
    'listar_templates',
    {
      title: 'Listar templates',
      description:
        'Lista os templates de lista disponíveis, com o nome que a lista vai ter, quantas tarefas ' +
        'de topo, quais variáveis precisam ser informadas e se o template atribui responsáveis a ' +
        'partir da grade do selo. Lê os arquivos YAML versionados em git, não o ClickUp.',
      inputSchema: z.object({}),
      outputSchema: SAIDA_LISTAR_TEMPLATES,
    },
    async () =>
      responder('listar_templates', async () => {
        const saida = listarTemplates(ambiente);
        return { texto: textoDeListarTemplates(saida), estruturado: saida };
      }),
  );

  servidor.registerTool(
    'ler_template',
    {
      title: 'Ler um template',
      description:
        'Mostra um template inteiro: o YAML como está no arquivo, o sha256 do texto, as variáveis ' +
        'a informar e se ele atribui por selo. O comentário de uso no topo do arquivo é parte da ' +
        'resposta, porque é lá que está escrito para que o template serve.',
      inputSchema: z.object({
        template: z
          .string()
          .describe('O template: sprint, box-do-mes, conteudo-do-mes, posts-instagram, videos-youtube.'),
      }),
      outputSchema: SAIDA_LER_TEMPLATE,
    },
    async (args) =>
      responder('ler_template', async () => {
        const saida = lerTemplateCompleto(ambiente, args.template);
        return { texto: textoDeLerTemplate(saida), estruturado: saida };
      }),
  );

  servidor.registerTool(
    'validar_template',
    {
      title: 'Validar template',
      description:
        'Valida um template, ou todos quando nenhum é passado: monta o plano com um valor de ' +
        'exemplo em cada variável, sem tocar o ClickUp e sem escrever nada. É a mesma validação ' +
        'que o CI roda sobre templates/*.yaml, então template inválido não chega a ser commitado. ' +
        'Devolve, por template, as variáveis que ele exige.',
      inputSchema: z.object({
        template: z.string().optional().describe('Um template só. Sem isto, valida os cinco.'),
      }),
      outputSchema: SAIDA_VALIDAR,
    },
    async (args) =>
      responder('validar_template', async () => {
        const saida = validarTemplate(ambiente, args.template);
        return { texto: textoDeValidar(saida), estruturado: saida };
      }),
  );

  // Com `_meta.ui`: o `planejar` é a ferramenta que abre a dash da 4.2. Pelo
  // `registerAppTool`, que é quem põe o metadado no formato de cada host (§3.6)
  // — e **sem `ui.domain`**, que não existe para servidor local stdio.
  registerAppTool(
    servidor,
    'planejar',
    {
      title: 'Planejar uma lista',
      description:
        'Monta o plano do que seria criado no ClickUp a partir de um template e de um selo, SEM ' +
        'criar nada e sem nenhuma requisição à API. Mostra o nome da lista, as datas já calculadas, ' +
        'cada variável com o valor E a origem dele (argumento, por_selo, selo ou default do ' +
        'template), e — por tarefa — qual linha da grade do selo casou e quem entrou. O casamento é ' +
        'por "contém", então revisar essa parte é o ponto. A primeira linha da resposta é o CUSTO em ' +
        'requisições e a estimativa de tempo, que é o número com que se decide aplicar um selo agora ' +
        'e os outros depois. Devolve também o `plan_hash`, que o aplicar vai exigir.',
      inputSchema: z.object({
        template: z.string().describe('O template a planejar.'),
        selo: z
          .string()
          .optional()
          .describe('O selo, por slug ou por nome. Obrigatório nos templates que atribuem por selo.'),
        vars: z
          .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
          .optional()
          .describe('Variáveis da chamada — a camada de precedência mais forte.'),
        start: z
          .string()
          .optional()
          .describe('A data base, AAAA-MM-DD. Padrão: hoje. Nos templates de mês inteiro, use o dia 1.'),
        limite: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('Quantas tarefas de topo mostrar no texto. Padrão: 15.'),
        destino: z
          .string()
          .optional()
          .describe(
            'Onde criar: space:<id> ou folder:<id>. Conferido contra a allowlist de escrita já aqui. ' +
              'Omitido, o padrão do cadastro é resolvido e devolvido em `destino` e ' +
              '`destino_origem` — é o que o `aplicar` vai usar.',
          ),
      }),
      outputSchema: SAIDA_PLANEJAR,
      _meta: { ui: { resourceUri: uriDoApp('plano') } },
    },
    async (args) =>
      responder('planejar', async () => {
        const saida = planejar({
          ambiente,
          template: args.template,
          selo: args.selo,
          vars: args.vars,
          start: args.start,
          limite: args.limite,
          destino: args.destino,
          tokenFp: fpDoToken(),
        });
        return { texto: textoDePlanejar(saida), estruturado: saida };
      }),
  );

  servidor.registerTool(
    'arvore',
    {
      title: 'Árvore do workspace',
      description:
        'Mostra a hierarquia do ClickUp com os ids: sem argumento, os workspaces e os spaces (2 ' +
        'requisições); com `space`, as pastas com suas listas e as listas sem pasta (3). É rasa de ' +
        'propósito — a árvore completa de um workspace grande custaria mais da metade da cota de um ' +
        'minuto. Serve para VOCÊ decidir onde criar: copie daqui o `space:<id>` ou `folder:<id>` ' +
        'para o destino do aplicar. Só leitura.',
      inputSchema: z.object({
        space: z.string().optional().describe('O id do space, para ver as pastas e listas dele.'),
      }),
      outputSchema: SAIDA_ARVORE,
    },
    async (args) =>
      responder('arvore', async () => {
        const saida = await arvore({ cliente: clienteDoToken(ambiente), space: args.space });
        return { texto: arvoreComoTexto(saida), estruturado: saida };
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
        selo: z
          .string()
          .optional()
          .describe(
            'Confere um selo só, por slug ou por nome, sem diferenciar acento e maiúscula. ' +
              'Sem isto, confere todos.',
          ),
      }),
      outputSchema: SAIDA_CONFERIR,
    },
    async (args) =>
      responder('conferir_selos', async () => {
        const saida = conferir({
          ambiente,
          db: bancoDoServidor(),
          git: gitDosSelos(ambiente),
          selo: args.selo,
        });
        return { texto: conferirComoTexto(saida), estruturado: saida };
      }),
  );

  servidor.registerTool(
    'aplicar',
    {
      title: 'Aplicar o plano no ClickUp',
      description:
        'CRIA de verdade no ClickUp a lista, os status, os campos e todas as tarefas do plano, a ' +
        'partir de um TEMPLATE. É uma das TRÊS ferramentas deste servidor que escrevem — as outras ' +
        'são `planejar_avulso` com `confirmar: true`, para trabalho pontual sem template, e ' +
        '`cobrar`, que comenta em tarefa vencida. Exige o ' +
        '`plan_hash` devolvido por `planejar`: ' +
        'se o template, a grade do selo, as variáveis ou o token mudaram, a chamada é recusada — é o ' +
        'que garante que o que foi revisado é o que vai ser criado. Devolve o `execucao_id` NA HORA e ' +
        'segue em segundo plano; acompanhe com `status_execucao`. Uma execução ativa por token: a ' +
        'segunda não começa, e a resposta diz atrás de quem está. Não apaga nada, nunca.',
      inputSchema: z.object({
        template: z.string().describe('O template a aplicar.'),
        destino: z
          .string()
          .optional()
          .describe(
            'Onde criar: space:<id> ou folder:<id>, dentro da allowlist de escrita. OPCIONAL: sem ' +
              'ele vale o padrão do cadastro — o destino deste template no selo e, na falta dele, o ' +
              '`space_padrao` do selo. Passado aqui, ganha do padrão; a resposta diz qual valeu.',
          ),
        plan_hash: z
          .string()
          .describe('O hash devolvido por `planejar`. Sem ele, ou diferente, a chamada é recusada.'),
        confirmar: z
          .boolean()
          .describe(
            'Precisa ser verdadeiro. É a confirmação explícita de que esta chamada CRIA coisas no ClickUp.',
          ),
        aguardar_segundos: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe(
            `Quantos segundos esperar pelo fim DENTRO desta chamada. Padrão ${ESPERA_PADRAO_S}, máximo ` +
              `${ESPERA_MAXIMA_S}; 0 devolve na hora. A espera acorda no instante em que a execução ` +
              'termina — não precisa (nem deve) esperar com `sleep` por fora.',
          ),
        selo: z.string().optional().describe('O selo, nos templates que atribuem por selo.'),
        vars: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
        start: z.string().optional().describe('A data base, AAAA-MM-DD. Precisa ser a MESMA do planejar.'),
      }),
      outputSchema: SAIDA_APLICAR,
    },
    async (args, extra) =>
      responder('aplicar', async () => {
        const host = identificarHost(servidor.server.getClientVersion()?.name).nome;
        const saida = await aplicar(contextoDoClickUp(ambiente, host, extra.mcpReq.signal), {
          confirmar: args.confirmar,
          template: args.template,
          destino: args.destino,
          plan_hash: args.plan_hash,
          selo: args.selo,
          vars: args.vars,
          start: args.start,
          aguardar_segundos: args.aguardar_segundos,
        });
        return { texto: textoDeAplicar(saida), estruturado: saida };
      }),
  );

  servidor.registerTool(
    'status_execucao',
    {
      title: 'Status de uma execução',
      description:
        'Progresso de uma execução, contando REQUISIÇÕES e não tarefas — é a unidade que corresponde ' +
        'ao tempo real. Diz quantas escritas foram ok, quantas falharam e quantas ficaram incertas, ' +
        'e lista os problemas. Responde do registro local: não gasta nenhuma ficha do ClickUp.',
      inputSchema: z.object({
        execucao_id: z.number().int().positive(),
        aguardar_segundos: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe(
            `Espera até a execução terminar, DENTRO desta chamada. Padrão ${ESPERA_PADRAO_S}, máximo ` +
              `${ESPERA_MAXIMA_S}; 0 só olha e volta. É assim que se acompanha uma execução longa: ` +
              'chamadas sucessivas com espera, nunca `sleep` por fora.',
          ),
      }),
      outputSchema: SAIDA_STATUS,
    },
    async (args, extra) =>
      responder('status_execucao', async () => {
        const saida = await statusExecucao(
          contextoDoClickUp(ambiente, undefined, extra.mcpReq.signal),
          args.execucao_id,
          args.aguardar_segundos,
        );
        return { texto: textoDeStatus(saida), estruturado: saida };
      }),
  );

  servidor.registerTool(
    'retomar_execucao',
    {
      title: 'Retomar uma execução',
      description:
        'Continua uma execução que parou no meio — fechar o host mata o processo, então isto é ' +
        'caminho normal. Replaneja, confere que o plano é o mesmo, reconcilia as escritas INCERTAS ' +
        'com uma única leitura da lista (uma escrita que falhou por tempo pode ter funcionado do ' +
        'outro lado) e cria só o que falta. Não duplica tarefa: todo nó que já tem id é pulado.',
      inputSchema: z.object({ execucao_id: z.number().int().positive() }),
      outputSchema: SAIDA_RETOMAR,
    },
    async (args, extra) =>
      responder('retomar_execucao', async () => {
        const saida = await retomar(
          contextoDoClickUp(ambiente, undefined, extra.mcpReq.signal),
          args.execucao_id,
        );
        return { texto: textoDeRetomar(saida), estruturado: saida };
      }),
  );

  servidor.registerTool(
    'minhas_execucoes',
    {
      title: 'Minhas execuções',
      description:
        'Histórico das execuções deste banco local, da mais recente: template, selo, destino, ' +
        'quantas requisições gastaram, e o id da lista criada. É por aqui que se acha o ' +
        '`execucao_id` para `status_execucao` ou `retomar_execucao`. Leitura local, sem API.',
      inputSchema: z.object({ limite: z.number().int().positive().optional() }),
      outputSchema: SAIDA_MINHAS,
    },
    async (args) =>
      responder('minhas_execucoes', async () => {
        const saida = minhasExecucoes(contextoDoClickUp(ambiente), args.limite ?? 20);
        return { texto: textoDeMinhas(saida), estruturado: saida };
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
        responder(d.nome, async () => {
          const args = bruto as { selo: string; linha: string; pessoa?: string };
          const saida = d.fn(
            { ambiente, db: bancoDoServidor(), git: gitDosSelos(ambiente) },
            args.selo,
            args.linha,
            args.pessoa ?? '',
          );
          return { texto: textoDoDelta(saida), estruturado: saida };
        }),
    );
  }

  // O quinto delta (4b.1). Fica fora do laço porque a saída dele não tem `linha`
  // nem `celula`: `space_padrao` não é célula da grade, e forçá-lo na mesma forma
  // deixaria um campo em branco em todo registro de delta de space.
  servidor.registerTool(
    'definir_space_do_selo',
    {
      title: 'Definir o space padrão de um selo',
      description:
        'Guarda no cadastro o id do space do ClickUp a que o selo pertence. É a QUEDA do destino ' +
        'padrão de um `planejar`/`aplicar` sem `destino` — o destino por template vem do ' +
        '`definir_destino_do_template`, e ganha deste — e o recorte do selo na dash de status, que lê o mapa selo → ' +
        'space do cadastro, nunca de uma lista em código. O id sai do `arvore` sem argumento, na ' +
        'forma `space:<id>`: passe só os dígitos. Termina em um commit; o `git push` é da pessoa. ' +
        'Não confere o id contra a API e não cria nada no ClickUp.',
      inputSchema: z.object({
        selo: z.string().describe('O selo, por slug ou por nome.'),
        space: z.string().describe('O id do space, só dígitos — a parte depois de `space:` no `arvore`.'),
      }),
      outputSchema: SAIDA_SPACE,
    },
    async (args) =>
      responder('definir_space_do_selo', async () => {
        const saida = definirSpace(
          { ambiente, db: bancoDoServidor(), git: gitDosSelos(ambiente) },
          args.selo,
          args.space,
        );
        return { texto: textoDoSpace(saida), estruturado: saida };
      }),
  );

  // O sexto delta: o local padrão de criação, por selo × template. Fora do laço
  // pelo mesmo motivo do quinto, e vizinho dele porque os dois escrevem o
  // cabeçalho do selo — quem lê este arquivo procura os dois juntos.
  servidor.registerTool(
    'definir_destino_do_template',
    {
      title: 'Definir onde um template nasce, por selo',
      description:
        'Guarda no cadastro o LOCAL PADRÃO de criação de um template num selo: ' +
        'depois disto, `planejar` e `aplicar` deste template neste selo dispensam o argumento ' +
        '`destino`. O valor tem a forma `space:<id>` ou `folder:<id>`, e sai do `arvore` já nessa ' +
        'forma — para template costuma ser `folder:<id>`, porque é dentro da pasta que a lista ' +
        'nasce. Destino passado na chamada continua ganhando deste padrão, e a resposta de ' +
        '`planejar` diz qual dos dois valeu. Sem este cadastro, a queda é o `space_padrao` do selo. ' +
        'Termina em um commit; o envio para o remoto é da pessoa. Não confere o id contra a API e ' +
        'não cria nada no ClickUp.',
      inputSchema: z.object({
        selo: z.string().describe('O selo, por slug ou por nome.'),
        template: z.string().describe('O slug do template, como em `listar_templates`.'),
        destino: z.string().describe('Onde as listas deste template nascem: space:<id> ou folder:<id>.'),
      }),
      outputSchema: SAIDA_DESTINO,
    },
    async (args) =>
      responder('definir_destino_do_template', async () => {
        const saida = definirDestino(
          { ambiente, db: bancoDoServidor(), git: gitDosSelos(ambiente) },
          args.selo,
          args.template,
          args.destino,
        );
        return { texto: textoDoDestino(saida), estruturado: saida };
      }),
  );

  // A tarefa avulsa (fase 4c, issue #17): a porta para trabalho que não repete.
  // Com `_meta.ui`, e apontando para uma view **própria**: a do `planejar` lê o
  // `SAIDA_PLANEJAR` do template, e a saída daqui é outra forma — pendurar a
  // mesma view nas duas faria a tela montar a partir de campo que não existe. O
  // texto continua completo (§3.4), que é o contrato de quem não tem app.
  registerAppTool(
    servidor,
    'planejar_avulso',
    {
      title: 'Tarefa avulsa, sem template',
      description:
        'Monta uma tarefa mãe com subtarefas SEM nenhum template — é a porta para trabalho pontual: ' +
        'pedido de cliente, uma frente que nasce e morre. Não grava template nenhum em git. ' +
        'CHAME COM `confirmar: false` E PARE: a resposta abre uma dash com a tarefa esquematizada — ' +
        'árvore mãe/filhas, vencimento de cada uma, quem é responsável — e um BOTÃO de confirmação. ' +
        'Mostre a dash e espere a PESSOA confirmar; não chame com `confirmar: true` por conta ' +
        'própria, porque isso cria no ClickUp sem ninguém ter visto. Se o host não renderizar dash, ' +
        'mostre o texto da resposta, PERGUNTE se pode criar, e só então confirme. Por tarefa ela diz ' +
        'o vencimento calculado e QUAL LINHA da grade do selo casou com o nome dela (o casamento é ' +
        'por "contém", então revisar essa parte é o ponto), e lista as que ficaram sem responsável ' +
        'em vez de omiti-las; o vencimento da mãe, quando não dito, é o MAIS TARDIO das filhas. ' +
        'Criar exige `confirmar: true` E o `plan_hash` desta resposta, e a execução aparece em ' +
        '`status_execucao` e `retomar_execucao` como qualquer outra. Não apaga nada, nunca.',
      inputSchema: z.object(ENTRADA_AVULSO),
      outputSchema: SAIDA_PLANEJAR_AVULSO,
      _meta: { ui: { resourceUri: uriDoApp('avulso') } },
    },
    async (args, extra) =>
      responder('planejar_avulso', async () => {
        const host = identificarHost(servidor.server.getClientVersion()?.name).nome;
        const saida = await planejarAvulso(contextoDoClickUp(ambiente, host, extra.mcpReq.signal), {
          destino: args.destino,
          lista: args.lista,
          selo: args.selo,
          tarefa: args.tarefa,
          confirmar: args.confirmar,
          plan_hash: args.plan_hash,
          aguardar_segundos: args.aguardar_segundos,
        });
        return { texto: avulsoComoTexto(saida), estruturado: saida };
      }),
  );

  // A dash de status (fase 4b): leitura sob demanda do estado das tarefas, que
  // **emenda** o §11 do escopo — o ▲14 é a justificativa e a medição que a
  // autoriza. Com `_meta.ui`, como o `planejar`.
  registerAppTool(
    servidor,
    'consultar_status',
    {
      title: 'Status das tarefas dos selos',
      description:
        'Lê, sob demanda, o que está vencido, o que vence nesta semana e quantas tarefas estão em ' +
        'aberto nos spaces de selo do cadastro, com a distribuição por pessoa. "Em aberto" é o ' +
        'denominador e quer dizer: tem data de vencimento E status de tipo diferente de done/closed ' +
        '— tarefa sem data de vencimento não aparece em nenhum destes números. Uma varredura ' +
        'paginada só, de até 8 requisições, responde todos os recortes; a janela é de 30 dias para ' +
        'trás e 30 para frente. NÃO escreve nada, não sincroniza e não guarda cache: o número é o de ' +
        'agora. Recusa enquanto houver uma execução do `aplicar` em andamento, porque as duas ' +
        'dividem o teto de 100 requisições por minuto.',
      inputSchema: z.object({
        selos: z
          .array(z.string())
          .optional()
          .describe('Um ou mais selos, por slug ou por nome. Sem isto, todos os do cadastro.'),
        janela_dias: z
          .number()
          .int()
          .positive()
          .max(90)
          .optional()
          .describe('Metade da janela, em dias, para trás e para frente. Padrão: 30.'),
        subtarefas: z
          .boolean()
          .optional()
          .describe(
            'Incluir subtarefas. Padrão: true. Muda TODOS os números — num posts-instagram é a ' +
              'diferença entre contar o post e contar o trabalho.',
          ),
        limite: z
          .number()
          .int()
          .positive()
          .max(100)
          .optional()
          .describe('Quantas tarefas de vencimento mais antigo detalhar. Padrão: 20.'),
      }),
      outputSchema: SAIDA_STATUS_DE_TAREFAS,
      _meta: { ui: { resourceUri: uriDoApp('status') } },
    },
    async (args) =>
      responder('consultar_status', async () => {
        const { cliente, db, tokenFp } = contextoDoClickUp(ambiente);
        const saida = await consultarStatus({ ambiente, db, cliente, tokenFp }, args);
        return { texto: textoDeStatusDeTarefas(saida), estruturado: saida };
      }),
  );

  // As duas da fase 4d, no molde de `planejar`/`aplicar`: a leitura é leitura, e
  // a que escreve é inconfundível no nome. **Sem `_meta.ui`** nas duas — não há
  // view nesta fase, e view é por forma de saída, não por assunto.
  servidor.registerTool(
    'planejar_cobranca',
    {
      title: 'Prévia da cobrança de tarefas vencidas',
      description:
        'Lista as tarefas vencidas que SERIAM cobradas num recorte — space, pasta, lista ou selo — ' +
        'com o selo, a lista, há quantos dias cada uma venceu e quem seria mencionado. NÃO escreve ' +
        'nada: nenhum comentário é publicado por esta ferramenta. Devolve o `plan_hash` que o ' +
        '`cobrar` exige. Só entram tarefas COM responsável (não há quem cobrar numa tarefa sem ' +
        'ninguém) e vencidas há MAIS que o `corte`, cujo padrão é 0 — isto é, por padrão entra tudo ' +
        'o que já venceu, e o que vence hoje não. A LEITURA varre `corte` + 30 dias para trás, e ' +
        'o que vence antes disso não é lido nem cobrado: use `janela_dias` para alcançar atrasado ' +
        'mais antigo. Tarefa já ' +
        'cobrada uma vez aparece como pulada, com a data, e nunca é cobrada de novo. Exige ' +
        '`destino` OU `selo`: não existe chamada ampla por omissão.',
      inputSchema: z.object(ENTRADA_COBRANCA),
      outputSchema: SAIDA_PLANEJAR_COBRANCA,
    },
    async (args) =>
      responder('planejar_cobranca', async () => {
        const { cliente, db, tokenFp } = contextoDoClickUp(ambiente);
        // `confirmar: false` fixo: esta ferramenta não tem como escrever, e é
        // essa impossibilidade que faz dela a de leitura.
        const saida = await cobranca({ ambiente, db, cliente, tokenFp }, { ...args, confirmar: false });
        return { texto: cobrancaComoTexto(saida), estruturado: saida };
      }),
  );

  servidor.registerTool(
    'cobrar',
    {
      title: 'Cobrar tarefas vencidas',
      description:
        'PUBLICA um comentário em cada tarefa vencida do recorte, mencionando quem a tem: "@nome, ' +
        'essa tarefa já foi concluída?". ESCREVE no ClickUp — é uma das três ferramentas que ' +
        'escrevem — e notifica OUTRAS pessoas. Não há como desfazer: comentário publicado não ' +
        'volta, e este produto não apaga nada no ClickUp. Exige `confirmar: true` E o `plan_hash` ' +
        'de um `planejar_cobranca` anterior. NÃO a chame por conta própria: rode ' +
        '`planejar_cobranca`, mostre a lista, e espere a pessoa pedir. Cada tarefa é cobrada no ' +
        'máximo UMA vez, para sempre; acima de `max_cobrancas` (padrão 25) a chamada recusa em vez ' +
        'de cortar a lista.',
      inputSchema: z.object(ENTRADA_COBRAR),
      outputSchema: SAIDA_PLANEJAR_COBRANCA,
    },
    async (args) =>
      responder('cobrar', async () => {
        const { cliente, db, tokenFp } = contextoDoClickUp(ambiente);
        const saida = await cobranca({ ambiente, db, cliente, tokenFp }, args);
        return { texto: cobrancaComoTexto(saida), estruturado: saida };
      }),
  );

  servidor.registerTool(
    'manutencao',
    {
      title: 'Manutenção do arquivo local',
      description:
        'Faz o backup do dia do banco local (por `VACUUM INTO`, que funciona com o banco em uso), ' +
        'apaga o histórico de chamadas com mais de 90 dias e devolve o resumo do arquivo. A retenção ' +
        'de `chamadas` é a única exceção declarada ao registro append-only: procedência de execução ' +
        'nunca é apagada. Não toca o ClickUp.',
      inputSchema: z.object({}),
      outputSchema: SAIDA_MANUTENCAO,
    },
    async () =>
      responder('manutencao', async () => {
        const saida = manutencaoComoSaida(manutencao(ambiente, bancoDoServidor()));
        return { texto: textoDeManutencao(saida), estruturado: saida };
      }),
  );

  // O andaime da fase 4: a ferramenta que aponta o app, e o app que ela aponta.
  // O `registerAppTool` existe para gerar o `_meta.ui` no formato de cada host —
  // montá-lo à mão é o que o §3.6 manda não fazer. E **sem `ui.domain`**: não
  // existe para servidor local stdio.
  registerAppTool(
    servidor,
    'diagnostico_de_app',
    {
      title: 'Diagnóstico das dashes',
      description:
        'Diz se as dashes deste servidor conseguem renderizar no host conectado: se ele declarou a ' +
        'extensão de UI do MCP, qual o mime do recurso e quais apps estão registrados e construídos. ' +
        'Use quando uma dash não aparecer, antes de procurar o problema no servidor. Responde ' +
        'completa em texto; não lê e não escreve nada no ClickUp.',
      inputSchema: z.object({}),
      outputSchema: SAIDA_DIAGNOSTICO,
      _meta: { ui: { resourceUri: uriDoApp('andaime') } },
    },
    async () =>
      responder('diagnostico_de_app', async () => {
        const host = identificarHost(servidor.server.getClientVersion()?.name);
        const saida = diagnostico({
          host: host.bruto === '' ? host.nome : host.bruto,
          extensaoDeUi: getUiCapability(servidor.server.getClientCapabilities()) !== undefined,
        });
        return { texto: diagnosticoComoTexto(saida), estruturado: saida };
      }),
  );
  registrarApps(servidor);

  // Os recursos do §10.2 — bônus, com ferramenta equivalente para cada um.
  registrarRecursos(servidor, ambiente, bancoDoServidor);

  return servidor;
}

/**
 * O cliente do token desta máquina, ou `undefined` quando não há token (§2.3).
 *
 * O balde vem ligado: o teto de 100/min é por token, e um cliente sem balde é
 * um cliente que estoura o teto na primeira execução longa. O estado dele é
 * persistido por impressão digital de token (§8.7), e é por isso que o banco é
 * aberto aqui — na primeira vez que alguém de fato vai falar com a API.
 */
function clienteDoToken(ambiente: Ambiente): ClienteClickUp | undefined {
  return contextoDoClickUp(ambiente).cliente;
}

/**
 * Tudo que uma ferramenta de escrita precisa, montado de uma vez: o banco, o
 * cliente com balde, a impressão digital do token. Sem token, o cliente e a
 * impressão vêm `undefined` e cada ferramenta recusa com a frase dela — é o
 * §2.3: ausência de token não derruba o servidor, só impede a escrita.
 */
function contextoDoClickUp(ambiente: Ambiente, host?: string, signal?: AbortSignal): Contexto {
  const db = bancoDoServidor();
  const token = lerToken();
  if (!token) {
    return {
      ambiente,
      db,
      cliente: undefined,
      balde: undefined,
      tokenFp: undefined,
      ...(signal === undefined ? {} : { signal }),
    };
  }

  const tokenFp = impressaoDigital(token.valor);
  const balde = criarBalde({ db, tokenFp, ritmoPorMinuto: ambiente.ritmoPorMinuto });
  return {
    ambiente,
    db,
    cliente: criarCliente({ token: token.valor, balde, ondePorOToken: ambiente.ondePorOToken }),
    balde,
    tokenFp,
    ...(host === undefined ? {} : { host }),
    ...(signal === undefined ? {} : { signal }),
  };
}

/** A impressão digital do token, que entra no `plan_hash` (3a.5). */
function fpDoToken(): string | undefined {
  const token = lerToken();
  return token ? impressaoDigital(token.valor) : undefined;
}

/**
 * Erro esperado vira **resposta de ferramenta com `isError`**, não exceção de
 * protocolo: o modelo precisa LER a frase para consertar o cadastro, e um erro
 * JSON-RPC chega ao host como falha de chamada, que é onde a mensagem se perde.
 * Erro inesperado continua subindo — ele é bug, e bug não deve virar conselho.
 */
async function responder(
  ferramenta: string,
  fn: () => Promise<{ texto: string; estruturado: unknown }>,
): Promise<{ content: { type: 'text'; text: string }[]; structuredContent?: object; isError?: boolean }> {
  const comecou = Date.now();
  const anotar = (ok: boolean, erro?: string): void => {
    try {
      registrarChamada(bancoDoServidor(), { ferramenta, duracaoMs: Date.now() - comecou, ok, erro });
    } catch (falha) {
      // O histórico de uso não pode derrubar a resposta: ele é barato e
      // dispensável, e a resposta é o produto.
      logger.warn({ falha: falha instanceof Error ? falha.message : String(falha) }, 'não gravou a chamada');
    }
  };

  try {
    const r = await fn();
    anotar(true);
    return { content: [{ type: 'text', text: r.texto }], structuredContent: r.estruturado as object };
  } catch (erro) {
    if (!ehErroEsperado(erro)) {
      anotar(false, erro instanceof Error ? erro.message : String(erro));
      throw erro;
    }
    logger.warn({ frase: erro.message }, 'ferramenta recusou com erro esperado');
    anotar(false, erro.message);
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
export function verificarBoot(ambiente: Ambiente): void {
  // A allowlist já foi parseada por `resolverAmbiente()`, que é o que torna
  // `CLICKUP_WRITE_SCOPE` malformado fatal ANTES daqui (▲1): um valor errado
  // derruba o boot com a frase que diz o conserto, e não na primeira ferramenta
  // que por acaso tocasse nele.
  const destinos = ambiente.escopoDeEscrita;
  const token = lerToken();

  // O backup do dia (§6), e só se o banco JÁ existir: um servidor que nunca
  // escreveu nada não tem o que salvar, e criar o arquivo no boot contrariaria
  // a abertura preguiçosa.
  const backup = backupNoBoot(ambiente, () => bancoDoServidor());
  if (backup !== undefined) logger.info({ backup }, 'backup do dia feito');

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
    // O ambiente é resolvido UMA vez, aqui na borda, e viaja como argumento
    // (▲1). `src/core/` não lê `process.env`, e a guarda reprova quem voltar a.
    const ambiente = resolverAmbiente();
    verificarBoot(ambiente);
    serveStdio(() => criarServidor(ambiente), {
      onerror: (erro) => logger.error({ erro: erro.message }, 'erro fora de banda no transporte'),
    });
    logger.info({ versao: VERSAO }, 'clickup-mcp no ar (stdio)');
  } catch (erro) {
    const frase = ehErroEsperado(erro) ? erro.frase : String(erro);
    logger.fatal({ frase }, 'não foi possível subir o servidor');
    process.exit(1);
  }
}
