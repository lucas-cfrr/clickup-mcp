import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { ehErroEsperado } from '../core/erros.ts';
import { escopoDeEscrita, lerToken } from '../lib/config.ts';
import { identificarHost } from '../lib/host.ts';
import { logger } from '../lib/logger.ts';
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
