import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ambienteDeTeste } from './ajuda.ts';
import { ErroEsperado } from '../src/core/erros.ts';
import { escopoDeEscrita, lerToken, SPACE_DE_TESTES } from '../src/lib/config.ts';
import { impressaoDigital, pareceTokenDoClickUp } from '../src/lib/fingerprint.ts';
import { identificarHost } from '../src/lib/host.ts';
import { comoTexto, meuAcesso } from '../src/mcp/tools/meu_acesso.ts';

/** O ambiente da suíte: a raiz deste repo, resolvida uma vez (▲1). */
const AMB = ambienteDeTeste();

// Montado em pedaços de propósito: a guarda `check:segredo` procura a FORMA de um
// token e não tem como saber que este é falso. Um literal aqui a faria reprovar o
// próprio repo — e a saída errada seria dar exceção à guarda, que é o comentário
// que alguém depois cola em cima de um token de verdade.
const TOKEN = ['pk', '1234567', 'A'.repeat(24)].join('_');
const OUTRO_TOKEN = ['pk', '7777777', 'B'.repeat(24)].join('_');

describe('token', () => {
  let dir: string;
  const envOriginal = { ...process.env };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-cfg-'));
    process.env['XDG_CONFIG_HOME'] = dir;
    delete process.env['CLICKUP_TOKEN'];
    delete process.env['CLICKUP_WRITE_SCOPE'];
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    process.env = { ...envOriginal };
  });

  function escreverToken(modo: number, valor = TOKEN): string {
    const pasta = join(dir, 'clickup-mcp');
    rmSync(pasta, { recursive: true, force: true });
    mkdirSync(pasta, { recursive: true, mode: 0o700 });
    writeFileSync(join(pasta, 'token'), valor, { flag: 'w', mode: modo });
    chmodSync(join(pasta, 'token'), modo);
    return join(pasta, 'token');
  }

  it('CLICKUP_TOKEN tem precedência sobre o arquivo', () => {
    escreverToken(0o600, OUTRO_TOKEN);
    process.env['CLICKUP_TOKEN'] = TOKEN;
    expect(lerToken()).toEqual({ valor: TOKEN, origem: 'env' });
  });

  it('arquivo com modo 600 é aceito', () => {
    escreverToken(0o600);
    expect(lerToken()).toEqual({ valor: TOKEN, origem: 'arquivo' });
  });

  it.each([0o644, 0o640, 0o666, 0o604])('arquivo com modo %s é RECUSADO', (modo) => {
    escreverToken(modo);
    expect(() => lerToken()).toThrow(ErroEsperado);
    try {
      lerToken();
    } catch (erro) {
      expect((erro as ErroEsperado).frase).toMatch(/chmod 600/);
      // A frase diz o problema em pt-BR, não despeja stack trace.
      expect((erro as ErroEsperado).frase).toMatch(/outros usuários da máquina/);
    }
  });

  it('sem token nenhum, devolve undefined (leitura continua possível)', () => {
    expect(lerToken()).toBeUndefined();
  });

  it('a impressão digital não contém o token, e é estável', () => {
    const fp = impressaoDigital(TOKEN);
    expect(fp).toBe(impressaoDigital(`  ${TOKEN}\n`)); // espaço em volta não muda
    expect(fp).toMatch(/^pk_…[0-9a-f]{12}$/);
    expect(fp).not.toContain('1234567');
    expect(TOKEN).not.toContain(fp.slice(4));
  });

  it('reconhece a forma de um token do ClickUp', () => {
    expect(pareceTokenDoClickUp(TOKEN)).toBe(true);
    expect(pareceTokenDoClickUp(['pk', 'abc', 'def'].join('_'))).toBe(false);
    expect(pareceTokenDoClickUp(['sk', '1234', 'abcd'].join('_'))).toBe(false);
  });

  it('meu_acesso NÃO devolve o valor do token em nenhum campo', () => {
    process.env['CLICKUP_TOKEN'] = TOKEN;
    const saida = meuAcesso(AMB, identificarHost('claude-code'));
    const serializado = JSON.stringify(saida) + comoTexto(saida);

    expect(serializado).not.toContain(TOKEN);
    expect(serializado).not.toContain('A'.repeat(24));
    expect(saida.token_fp).toBe(impressaoDigital(TOKEN));
    expect(saida.tem_token).toBe(true);
  });

  it('sem token, meu_acesso diz ONDE pôr o token', () => {
    const saida = meuAcesso(AMB, identificarHost('claude-code'));
    expect(saida.tem_token).toBe(false);
    expect(comoTexto(saida)).toMatch(/CLICKUP_TOKEN/);
    expect(comoTexto(saida)).toMatch(/modo 600/);
  });

  it('com arquivo frouxo, meu_acesso DIZ o problema em vez de calar', () => {
    escreverToken(0o644);
    const saida = meuAcesso(AMB, identificarHost('claude-code'));
    expect(saida.tem_token).toBe(false);
    expect(saida.aviso).toMatch(/chmod 600/);
  });
});

describe('allowlist de destino', () => {
  const envOriginal = { ...process.env };
  afterEach(() => {
    process.env = { ...envOriginal };
  });

  it('sem a env, o padrão é SÓ o space de testes', () => {
    delete process.env['CLICKUP_WRITE_SCOPE'];
    expect(escopoDeEscrita()).toEqual([{ tipo: 'space', id: SPACE_DE_TESTES }]);
  });

  it('aceita space e folder separados por vírgula', () => {
    process.env['CLICKUP_WRITE_SCOPE'] = 'space:111, folder:222';
    expect(escopoDeEscrita()).toEqual([
      { tipo: 'space', id: '111' },
      { tipo: 'folder', id: '222' },
    ]);
  });

  it('recusa forma inválida com frase que mostra o exemplo', () => {
    process.env['CLICKUP_WRITE_SCOPE'] = 'lista:999';
    expect(() => escopoDeEscrita()).toThrow(/space:<id>, folder:<id> ou list:<id>/);
  });
});

describe('host', () => {
  it('o Claude Code não renderiza app e é o teto mais restrito', () => {
    const code = identificarHost('claude-code');
    const desktop = identificarHost('claude-desktop');
    expect(code.renderizaApp).toBe(false);
    expect(desktop.renderizaApp).toBe(true);
    expect(code.tetoDeResposta).toBeLessThan(desktop.tetoDeResposta);
  });

  it('host desconhecido não renderiza app (degradar, não quebrar)', () => {
    expect(identificarHost(undefined).renderizaApp).toBe(false);
    expect(identificarHost('algum-host-novo').nome).toBe('outro');
  });

  it('o modo agente do Claude é reconhecido pelo prefixo, com o conector no fim', () => {
    // `local-agent-mode-clickup` foi o que o handshake trouxe em 27/10/2026, e o
    // sufixo é o nome do conector: casar a string inteira daria um host novo a
    // cada servidor acoplado, e todos cairiam em `outro` — que diz que NÃO
    // renderiza app, quando este renderiza.
    const agente = identificarHost('local-agent-mode-clickup');
    expect(agente.nome).toBe('claude-agent-mode');
    expect(agente.renderizaApp).toBe(true);
    expect(identificarHost('local-agent-mode-outro-servidor').nome).toBe('claude-agent-mode');
  });
});
