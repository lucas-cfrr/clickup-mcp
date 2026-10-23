import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { ehErroEsperado } from '../core/erros.ts';
import { logger } from '../lib/logger.ts';
import { identificarHost } from '../lib/host.ts';
import { CAPACIDADES } from './capacidades.ts';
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

  return servidor;
}

export function iniciar(): void {
  // `process.exit` só no caminho de erro fatal de boot, e ANTES de o transporte
  // conectar (§2.2). Depois disso, erro vira resposta JSON-RPC, não saída.
  try {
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
