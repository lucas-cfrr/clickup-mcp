import { pino } from 'pino';

/**
 * O logger escreve em `stderr`. SEMPRE.
 *
 * Num servidor stdio, `stdout` é o canal JSON-RPC (§2.2): um `console.log` solto
 * corrompe a conversa com o host, e o sintoma não é um log a mais — é o servidor
 * caindo sem explicação, ou ferramenta que "desaparece". O host mostra `stderr`
 * no log dele, que é onde se depura.
 *
 * `pino.destination(2)` é o descritor 2 = stderr. Não trocar por
 * `pino()` sem argumento: o default do pino é stdout.
 */
const nivel = process.env['CLICKUP_MCP_LOG_LEVEL'] ?? 'info';

export const logger = pino(
  {
    level: nivel,
    base: null, // sem pid/hostname: é um processo local, não um serviço
    // Nunca deixar o valor de um token entrar no log, nem por acidente de
    // objeto despejado inteiro.
    redact: {
      paths: ['token', 'CLICKUP_TOKEN', '*.token', 'headers.authorization', '*.authorization'],
      censor: '[redigido]',
    },
  },
  pino.destination(2),
);

export type Logger = typeof logger;
