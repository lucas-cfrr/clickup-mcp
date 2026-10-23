import { z } from 'zod';
import { ErroEsperado } from '../../core/erros.ts';
import { escopoDeEscrita, lerToken, ONDE_POR_O_TOKEN } from '../../lib/config.ts';
import { impressaoDigital, pareceTokenDoClickUp } from '../../lib/fingerprint.ts';
import type { Host } from '../../lib/host.ts';

export const SAIDA = z.object({
  tem_token: z.boolean(),
  token_fp: z.string().optional(),
  origem_do_token: z.enum(['env', 'arquivo']).optional(),
  forma_valida: z.boolean().optional(),
  escrita_permitida_em: z.array(z.string()),
  host: z.string(),
  renderiza_app: z.boolean(),
  aviso: z.string().optional(),
});

export type Saida = z.infer<typeof SAIDA>;

/**
 * O que este processo alcança — e **nunca o valor do token** (§7.1). A resposta
 * leva impressão digital, origem, destino permitido e qual host está conectado.
 */
export function meuAcesso(host: Host): Saida {
  const destinos = escopoDeEscrita().map((d) => `${d.tipo}:${d.id}`);

  let token: ReturnType<typeof lerToken>;
  let aviso: string | undefined;
  try {
    token = lerToken();
  } catch (erro) {
    // Modo frouxo no arquivo é recusa, mas `meu_acesso` é a ferramenta de
    // diagnóstico: ela precisa DIZER o problema, não calar.
    if (!(erro instanceof ErroEsperado)) throw erro;
    aviso = erro.frase;
  }

  if (!token) {
    return {
      tem_token: false,
      escrita_permitida_em: destinos,
      host: host.nome,
      renderiza_app: host.renderizaApp,
      aviso: aviso ?? ONDE_POR_O_TOKEN,
    };
  }

  const forma = pareceTokenDoClickUp(token.valor);
  return {
    tem_token: true,
    token_fp: impressaoDigital(token.valor),
    origem_do_token: token.origem,
    forma_valida: forma,
    escrita_permitida_em: destinos,
    host: host.nome,
    renderiza_app: host.renderizaApp,
    ...(forma ? {} : { aviso: 'o token não tem a forma pk_<id>_<segredo>; confira se foi copiado inteiro.' }),
  };
}

/** O texto é o contrato (§3.4): a resposta tem de ser completa sem app nenhum. */
export function comoTexto(s: Saida): string {
  const origem = s.origem_do_token === 'env' ? 'CLICKUP_TOKEN' : 'arquivo ~/.config/clickup-mcp/token';
  const linhas = [
    s.tem_token
      ? `Token: presente (${s.token_fp}), vindo de ${origem}.`
      : 'Token: ausente — nenhuma escrita é possível.',
    `Escrita permitida em: ${s.escrita_permitida_em.join(', ')}`,
    `Host: ${s.host} (${s.renderiza_app ? 'renderiza MCP App' : 'não renderiza app; a resposta em texto é o contrato'})`,
  ];
  if (s.aviso) linhas.push('', s.aviso);
  return linhas.join('\n');
}
