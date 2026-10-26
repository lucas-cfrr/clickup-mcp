import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

/**
 * Meta-teste: as guardas de §9.3 reprovam de verdade quando a violação é
 * plantada. Restrição sem guarda é parágrafo, e parágrafo é como a regra morre —
 * mas guarda que não reprova é pior, porque dá a sensação de estar protegido.
 */
const RAIZ = new URL('..', import.meta.url).pathname;
const ALVO = join(RAIZ, 'src', 'core', 'erros.ts');
const original = readFileSync(ALVO, 'utf8');

function rodar(script: string): { ok: boolean; saida: string } {
  try {
    const saida = execFileSync('node', [join('scripts', script)], {
      cwd: RAIZ,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { ok: true, saida };
  } catch (erro) {
    const e = erro as { stderr?: string; stdout?: string };
    return { ok: false, saida: `${e.stderr ?? ''}${e.stdout ?? ''}` };
  }
}

/**
 * `check-templates` é `.mts` e precisa do flag — a invocação é a do package.json.
 * `spawnSync` em vez de `execFileSync` porque a guarda fala em **stderr** também
 * quando passa (o `stdout` pertence ao protocolo, §12), e `execFileSync` só
 * devolve o stderr no caminho de erro.
 */
function rodarTs(script: string): { ok: boolean; saida: string } {
  const r = spawnSync('node', ['--experimental-strip-types', join('scripts', script)], {
    cwd: RAIZ,
    encoding: 'utf8',
  });
  return { ok: r.status === 0, saida: `${r.stderr ?? ''}${r.stdout ?? ''}` };
}

describe('a guarda de template (§5.1)', () => {
  const PLANTADO = join(RAIZ, 'templates', 'zz-plantado.yaml');
  afterEach(() => rmSync(PLANTADO, { force: true }));

  it('passa nos 5 templates e no cadastro como estão', () => {
    const r = rodarTs('check-templates.mts');
    expect(r.ok, r.saida).toBe(true);
    expect(r.saida).toMatch(/5 template\(s\) montam plano/);
  });

  it('reprova template sem a seção list', () => {
    writeFileSync(PLANTADO, 'tasks:\n  - name: T\n');
    const r = rodarTs('check-templates.mts');
    expect(r.ok).toBe(false);
    expect(r.saida).toMatch(/zz-plantado/);
    expect(r.saida).toMatch(/seção 'list'/);
  });

  it('reprova {{dia}} FORA de uma tarefa com repeat — é o ponto do "exemplo" em cada variável', () => {
    // `dia` e `n` não são preenchidas de propósito: é isso que faz uso fora de
    // `repeat` continuar dando erro, em vez de passar com valor inventado.
    writeFileSync(PLANTADO, 'list:\n  name: Lista\ntasks:\n  - name: Post do dia {{dia}}\n');
    const r = rodarTs('check-templates.mts');
    expect(r.ok).toBe(false);
    expect(r.saida).toMatch(/variável 'dia' não informada/);
  });

  it('reprova statuses sem closed', () => {
    writeFileSync(PLANTADO, 'list:\n  name: L\nstatuses:\n  - {name: a, type: open}\n');
    const r = rodarTs('check-templates.mts');
    expect(r.ok).toBe(false);
    expect(r.saida).toMatch(/ao menos um 'closed'/);
  });
});

describe('as guardas de §9.3', () => {
  afterEach(() => writeFileSync(ALVO, original));

  it('passam no repo como ele está', () => {
    for (const script of [
      'check-sem-stdout.mjs',
      'check-core-puro.mjs',
      'check-sem-segredo.mjs',
      'check-migration-numbering.mjs',
    ]) {
      expect(rodar(script).ok, `${script} reprovou no repo limpo`).toBe(true);
    }
  });

  it('check-sem-stdout reprova um console.log plantado', () => {
    appendFileSync(ALVO, '\nconsole.log("isto corrompe o JSON-RPC");\n');
    const r = rodar('check-sem-stdout.mjs');
    expect(r.ok).toBe(false);
    expect(r.saida).toMatch(/erros\.ts/);
    expect(r.saida).toMatch(/canal JSON-RPC/);
  });

  it('check-sem-stdout reprova process.stdout.write', () => {
    appendFileSync(ALVO, '\nprocess.stdout.write("x");\n');
    expect(rodar('check-sem-stdout.mjs').ok).toBe(false);
  });

  it('check-core-puro reprova import da SDK do MCP dentro de core/', () => {
    appendFileSync(ALVO, "\nimport { McpServer } from '@modelcontextprotocol/server';\n");
    const r = rodar('check-core-puro.mjs');
    expect(r.ok).toBe(false);
    expect(r.saida).toMatch(/importa a SDK do MCP/);
  });

  it('check-core-puro reprova process.exit dentro de core/', () => {
    appendFileSync(ALVO, '\nprocess.exit(1);\n');
    expect(rodar('check-core-puro.mjs').saida).toMatch(/process\.exit/);
  });

  it('nenhuma guarda confunde prosa com código: `pk_` em comentário passa', () => {
    appendFileSync(ALVO, '\n// o token tem a forma pk_<id>_<segredo> e nunca aparece aqui\n');
    expect(rodar('check-sem-segredo.mjs').ok).toBe(true);
  });
});
