import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

/** Quanto esperar no máximo antes de desistir — rede, não cronômetro. */
const TETO_DA_CONVERSA_MS = 8000;

/**
 * Conversa JSON-RPC com o servidor subido num processo filho.
 *
 * A espera é por **mensagem completa**, não por tempo: manda o `initialize`, e
 * só manda o resto quando a resposta de `id: 1` chega inteira; termina quando as
 * três respostas chegaram. A versão anterior usava `setTimeout` fixo (200 ms e
 * 900 ms) e falhava 1 em 3 rodadas da suíte inteira, sempre com
 * `SyntaxError: Unexpected end of JSON input`: sob contenção de CPU a última
 * resposta ainda estava no meio do caminho, e o teste dava `JSON.parse` num
 * pedaço de linha. O sintoma acusava o servidor por um defeito do teste.
 *
 * E o `stdout` devolvido tem **só linhas completas**: o resto do buffer, se
 * sobrar, é descartado. Linha pela metade é artefato de leitura, e deixá-la
 * passar é o que transformava carga da máquina em falha de protocolo.
 */
function conversar(env: Record<string, string> = {}): Promise<Conversa> {
  return new Promise((resolver, rejeitar) => {
    const filho = spawn('node', ['dist/server.js', '--stdio'], {
      cwd: RAIZ,
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const linhas: string[] = [];
    const idsVistos = new Set<number>();
    let parcial = '';
    let stderr = '';
    let encerrado = false;
    let pediuORestante = false;

    const encerrar = () => {
      if (encerrado) return;
      encerrado = true;
      clearTimeout(teto);
      filho.kill();
      resolver({ stdout: linhas.length > 0 ? `${linhas.join('\n')}\n` : '', stderr });
    };

    const teto = setTimeout(encerrar, TETO_DA_CONVERSA_MS);

    const enviar = (o: unknown) => filho.stdin.write(`${JSON.stringify(o)}\n`);

    filho.stdout.setEncoding('utf8').on('data', (pedaco: string) => {
      parcial += pedaco;
      const partes = parcial.split('\n');
      parcial = partes.pop() ?? ''; // o que não terminou em \n ainda não é mensagem
      for (const linha of partes.filter(Boolean)) {
        linhas.push(linha);
        try {
          const id = (JSON.parse(linha) as { id?: number }).id;
          if (typeof id === 'number') idsVistos.add(id);
        } catch {
          // Linha completa e não-JSON é exatamente o que este arquivo existe
          // para pegar: deixa passar para a asserção falhar com a linha à mão.
        }
      }

      // O handshake: só depois do initialize respondido é que o resto vale.
      if (idsVistos.has(1) && !idsVistos.has(2) && !pediuORestante) {
        pediuORestante = true;
        enviar({ jsonrpc: '2.0', method: 'notifications/initialized' });
        enviar({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
        enviar({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: { name: 'meu_acesso', arguments: {} },
        });
      }

      if (idsVistos.has(1) && idsVistos.has(2) && idsVistos.has(3)) encerrar();
    });

    filho.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    filho.on('error', rejeitar);
    // Servidor que morre sozinho não é motivo de esperar o teto: as asserções
    // dizem mais que um timeout.
    filho.on('exit', encerrar);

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

    // O texto sozinho carrega a resposta inteira: token e host.
    expect(texto).toMatch(/Token:/);
    expect(texto).not.toMatch(/Escrita permitida em:/);
    expect(texto).toMatch(/Host: claude-code/);
  }, 10_000);
});

describe('verificações de boot', () => {
  /**
   * O critério de pronto da tarefa 0.4: arquivo de token com modo frouxo é
   * recusado **no boot**, não quando a primeira escrita falhar. A diferença
   * importa: subir o servidor como se estivesse tudo bem é esconder um problema
   * que não tem conserto depois — o token já foi lido por quem quer que tenha
   * acesso ao arquivo.
   */
  /**
   * O boot que SOBE é morto **quando ele diz que subiu**, não depois de um prazo.
   *
   * O prazo fixo de 800 ms funcionava com a suíte pequena e passou a reprovar
   * quando ela cresceu: o boot custa ~350 ms numa máquina ociosa, e com 28
   * arquivos em 8 núcleos ele não cabe ali — a falha dizia "não subiu" quando o
   * que faltou foi CPU. É o mesmo conserto que o teste de `stdout` deste arquivo
   * já tinha recebido: **esperar a linha, não o relógio.** O teto que sobra existe
   * só para a falha ter prazo em vez de pendurar o `it`.
   */
  function subir(env: Record<string, string>): Promise<{ codigo: number | null; stderr: string }> {
    return new Promise((resolver, rejeitar) => {
      const filho = spawn('node', ['dist/server.js', '--stdio'], {
        cwd: RAIZ,
        env: { ...process.env, ...env },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let stderr = '';
      // Teto generoso: quem decide o fim é a linha do servidor ou a morte dele.
      const teto = setTimeout(() => filho.kill(), 8000);
      filho.stderr.setEncoding('utf8').on('data', (d: string) => {
        stderr += d;
        if (/clickup-mcp no ar/.test(stderr)) filho.kill();
      });
      filho.on('error', (erro) => {
        clearTimeout(teto);
        rejeitar(erro);
      });
      filho.on('exit', (codigo) => {
        clearTimeout(teto);
        resolver({ codigo, stderr });
      });
    });
  }

  it('token com modo 644 derruba o boot com frase em pt-BR', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-boot-'));
    mkdirSync(join(dir, 'clickup-mcp'), { recursive: true });
    const arquivo = join(dir, 'clickup-mcp', 'token');
    writeFileSync(arquivo, ['pk', '1234567', 'D'.repeat(24)].join('_'));
    chmodSync(arquivo, 0o644);

    const { codigo, stderr } = await subir({ XDG_CONFIG_HOME: dir });
    rmSync(dir, { recursive: true, force: true });

    expect(codigo).toBe(1);
    expect(stderr).toMatch(/modo 644/);
    expect(stderr).toMatch(/chmod 600/);
    expect(stderr).not.toMatch(/at Object\.|at Module\./); // frase, não stack trace
  }, 10_000);

  it('CLICKUP_WRITE_SCOPE setado não derruba o boot: sobe e AVISA em stderr', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-boot-escopo-'));
    const { codigo, stderr } = await subir({ XDG_CONFIG_HOME: dir, CLICKUP_WRITE_SCOPE: 'lista:999' });
    rmSync(dir, { recursive: true, force: true });

    expect(codigo).not.toBe(1);
    expect(stderr).toMatch(/CLICKUP_WRITE_SCOPE não tem mais efeito/);
    expect(stderr).toMatch(/clickup-mcp no ar/);
  }, 10_000);

  it('AUSÊNCIA de token não derruba o boot: a leitura continua possível', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-boot-vazio-'));
    const { codigo, stderr } = await subir({ XDG_CONFIG_HOME: dir });
    rmSync(dir, { recursive: true, force: true });

    expect(codigo).not.toBe(1); // morreu pelo kill(), não por recusa
    expect(stderr).toMatch(/sem token/);
    expect(stderr).toMatch(/clickup-mcp no ar/);
  }, 10_000);
});
