import { createHash } from 'node:crypto';

/**
 * A impressão digital de um token: o prefixo e 12 hex de sha256.
 *
 * É a ÚNICA forma do token aparecer em qualquer lugar — registro, log, resposta
 * de ferramenta (§2.3). `meu_acesso` responde isto, nunca o valor.
 *
 * O prefixo entra porque identifica a conta sem revelar nada (`pk_` é público no
 * formato do ClickUp) e porque ajuda a diagnosticar "o token não parece um token".
 */
export function impressaoDigital(token: string): string {
  const limpo = token.trim();
  const hash = createHash('sha256').update(limpo).digest('hex').slice(0, 12);
  const prefixo = limpo.slice(0, 3) === 'pk_' ? 'pk_' : 'token_';
  return `${prefixo}…${hash}`;
}

/** Um token do ClickUp tem a forma `pk_<id>_<segredo>`. Só a forma, sem rede. */
export function pareceTokenDoClickUp(token: string): boolean {
  return /^pk_\d+_[A-Za-z0-9]+$/.test(token.trim());
}
