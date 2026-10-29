import { constants } from 'node:fs';
import { accessSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Ambiente } from '../core/ambiente.ts';
import { ritmoConfigurado } from '../core/clickup/balde.ts';
import { ErroEsperado } from '../core/erros.ts';
import type { Destino } from '../core/plano/destino.ts';
import { caminhoDoArquivoDeSelos } from '../core/selos/arquivo.ts';
import { diretorioDeTemplates } from '../core/template/arquivo.ts';

/** Onde pôr o token — a frase que toda recusa de escrita repete (§2.3). */
export const ONDE_POR_O_TOKEN = [
  'Para agir no ClickUp é preciso um token. Em ordem de precedência:',
  '  1. CLICKUP_TOKEN no bloco "env" da config do host (ver README);',
  `  2. ${join(diretorioDeConfig(), 'token')}, arquivo com modo 600.`,
  'O token é pessoal, vale para o workspace inteiro e não expira — nunca o cole numa conversa.',
].join('\n');

export function diretorioDeConfig(): string {
  const base = process.env['XDG_CONFIG_HOME'] ?? join(homedir(), '.config');
  return join(base, 'clickup-mcp');
}

export function caminhoDoBanco(): string {
  if (process.env['CLICKUP_MCP_DB']) return process.env['CLICKUP_MCP_DB'];
  const base = process.env['XDG_DATA_HOME'] ?? join(homedir(), '.local', 'share');
  return join(base, 'clickup-mcp', 'dados.db');
}

export function diretorioDeBackups(): string {
  return join(dirname(caminhoDoBanco()), 'backups');
}

/** A raiz do repo, de onde saem `selos/` e `templates/` — repo único (B1b do plano). */
export function raizDoRepo(): string {
  return process.env['CLICKUP_MCP_RAIZ'] ?? join(import.meta.dirname, '..', '..');
}

export type OrigemDoToken = 'env' | 'arquivo';

export interface Token {
  readonly valor: string;
  readonly origem: OrigemDoToken;
}

/**
 * O token, na ordem de precedência de §2.3 — e NUNCA por ferramenta MCP: um `pk_`
 * digitado numa conversa entra no contexto do modelo, no transcript do cliente e
 * no histórico de quem copiou e colou.
 *
 * Devolve `undefined` quando não há token: as ferramentas de leitura que não
 * dependem do ClickUp continuam funcionando, e toda escrita recusa com
 * `ONDE_POR_O_TOKEN`.
 *
 * Um arquivo com modo mais frouxo que 600 é **recusado**, não aceito com aviso.
 * Não há cofre cifrado, de propósito (§2.3): cifrar com chave que mora na mesma
 * máquina, no mesmo perfil, ao lado do arquivo cifrado, não protege contra nada
 * que já não tenha acesso aos dois.
 */
export function lerToken(): Token | undefined {
  const doEnv = process.env['CLICKUP_TOKEN']?.trim();
  if (doEnv) return { valor: doEnv, origem: 'env' };

  const caminho = join(diretorioDeConfig(), 'token');
  try {
    accessSync(caminho, constants.R_OK);
  } catch {
    return undefined;
  }

  const modo = statSync(caminho).mode & 0o777;
  if (modo & 0o077) {
    throw new ErroEsperado(
      `o arquivo de token ${caminho} está com modo ${modo.toString(8).padStart(3, '0')}, ` +
        'que deixa outros usuários da máquina lerem o token.',
      `Conserte com:  chmod 600 ${caminho}`,
    );
  }

  const valor = readFileSync(caminho, 'utf8').trim();
  if (!valor) {
    throw new ErroEsperado(`o arquivo de token ${caminho} está vazio.`, ONDE_POR_O_TOKEN);
  }
  return { valor, origem: 'arquivo' };
}

/**
 * A allowlist de destino de escrita (§7.2). **Sem a env, o padrão é só o space
 * de testes** — produção exige configuração explícita no host.
 */
export const SPACE_DE_TESTES = '90177957205';

export type { Destino };

export function escopoDeEscrita(): readonly Destino[] {
  const bruto = process.env['CLICKUP_WRITE_SCOPE']?.trim();
  if (!bruto) return [{ tipo: 'space', id: SPACE_DE_TESTES }];

  const destinos: Destino[] = [];
  const problemas: string[] = [];
  for (const parte of bruto
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)) {
    const [tipo, id] = parte.split(':');
    // `list:` entrou na fase 4c, e entra **literal**: `space:X` liberado não
    // autoriza `list:Y` dentro de `X`. Ver `exigirDestinoPermitido`.
    if ((tipo !== 'space' && tipo !== 'folder' && tipo !== 'list') || !id) {
      problemas.push(`'${parte}' não tem a forma space:<id>, folder:<id> ou list:<id>`);
      continue;
    }
    destinos.push({ tipo, id });
  }
  if (problemas.length > 0) {
    throw new ErroEsperado(
      `CLICKUP_WRITE_SCOPE inválido: ${problemas.join('; ')}.`,
      'Exemplo: CLICKUP_WRITE_SCOPE=space:90177957205,folder:901234567,list:901234567',
    );
  }
  return destinos;
}

export function garantirDiretorio(caminho: string): void {
  mkdirSync(caminho, { recursive: true, mode: 0o700 });
}

/**
 * **▲1: o ambiente, resolvido numa chamada só, na borda.** É aqui — e só aqui —
 * que `process.env` é lido para configuração; `src/core/` recebe o resultado e
 * a guarda `pnpm check:core` reprova quem voltar a adivinhar.
 *
 * Resolver tudo de uma vez tem uma consequência que vale: `CLICKUP_WRITE_SCOPE`
 * ou `CLICKUP_RATE_LIMIT` escritos errado **falham no boot**, com a frase que diz
 * o conserto, e não na primeira ferramenta que por acaso tocar naquele valor.
 */
export function resolverAmbiente(): Ambiente {
  const raiz = raizDoRepo();
  return {
    raiz,
    caminhoDoCadastro: caminhoDoArquivoDeSelos(raiz),
    diretorioDeTemplates: diretorioDeTemplates(raiz),
    caminhoDoBanco: caminhoDoBanco(),
    diretorioDeBackups: diretorioDeBackups(),
    escopoDeEscrita: escopoDeEscrita(),
    ritmoPorMinuto: ritmoConfigurado(process.env['CLICKUP_RATE_LIMIT']),
    ondePorOToken: ONDE_POR_O_TOKEN,
    envDoProcesso: process.env,
  };
}
