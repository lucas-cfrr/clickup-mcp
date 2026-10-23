import { spawn } from 'node:child_process';
import { describe, expect, it } from 'vitest';

/**
 * A guarda dinâmica de §2.2, e a razão de existir ao lado da estática
 * (scripts/check-sem-stdout.mjs): esta pega o que a estática não vê — `pino`
 * configurado para `stdout`, uma dependência que imprime no import, um
 * `pino-pretty` ligado por engano. O sintoma que se evita não é um log a mais,
 * é o servidor "caindo sem explicação".
 */
const RAIZ = new URL('..', import.meta.url).pathname;

interface Conversa {
  readonly stdout: string;
  readonly stderr: string;
}

function conversar(env: Record<string, string> = {}): Promise<Conversa> {
  return new Promise((resolver, rejeitar) => {
    const filho = spawn('node', ['dist/server.js', '--stdio'], {
      cwd: RAIZ,
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    filho.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    filho.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    filho.on('error', rejeitar);

    const enviar = (o: unknown) => filho.stdin.write(`${JSON.stringify(o)}\n`);
    enviar({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'claude-code', version: '0' },
      },
    });
    setTimeout(() => {
      enviar({ jsonrpc: '2.0', method: 'notifications/initialized' });
      enviar({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      enviar({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'meu_acesso', arguments: {} } });
    }, 200);
    setTimeout(() => {
      filho.kill();
      resolver({ stdout, stderr });
    }, 900);
  });
}

describe('stdout pertence ao protocolo', () => {
  it('todo byte de stdout é uma mensagem JSON-RPC válida', async () => {
    const { stdout } = await conversar();
    const linhas = stdout.trim().split('\n').filter(Boolean);

    expect(linhas.length).toBeGreaterThanOrEqual(3);
    for (const linha of linhas) {
      const mensagem = JSON.parse(linha) as { jsonrpc?: string };
      expect(mensagem.jsonrpc, `linha não-JSON-RPC em stdout: ${linha.slice(0, 120)}`).toBe('2.0');
    }
  }, 10_000);

  it('o log vai para stderr, mesmo em nível debug', async () => {
    const { stdout, stderr } = await conversar({ CLICKUP_MCP_LOG_LEVEL: 'debug' });

    expect(stderr).toMatch(/clickup-mcp no ar/);
    for (const linha of stdout.trim().split('\n').filter(Boolean)) {
      expect(JSON.parse(linha)).toHaveProperty('jsonrpc', '2.0');
    }
  }, 10_000);

  it('a capacidade da extensão de UI é declarada no initialize', async () => {
    const { stdout } = await conversar();
    const primeira = JSON.parse(stdout.trim().split('\n')[0] as string) as {
      result?: { capabilities?: { extensions?: Record<string, unknown> } };
    };
    // Causa-raiz confirmada de app invisível (§3.2): servidor que não declara.
    expect(primeira.result?.capabilities?.extensions).toHaveProperty('io.modelcontextprotocol/ui');
  }, 10_000);

  it('meu_acesso responde completo em TEXTO, sem app (§3.4)', async () => {
    const { stdout } = await conversar();
    const respostas = stdout
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { id?: number; result?: { content?: { text?: string }[] } });
    const chamada = respostas.find((r) => r.id === 3);
    const texto = chamada?.result?.content?.[0]?.text ?? '';

    // O texto sozinho carrega a resposta inteira: token, destino e host.
    expect(texto).toMatch(/Token:/);
    expect(texto).toMatch(/Escrita permitida em:/);
    expect(texto).toMatch(/Host: claude-code/);
  }, 10_000);
});
