import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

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
function rodarTs(script: string, raiz?: string): { ok: boolean; saida: string } {
  const r = spawnSync('node', ['--experimental-strip-types', join('scripts', script)], {
    cwd: RAIZ,
    encoding: 'utf8',
    ...(raiz === undefined ? {} : { env: { ...process.env, CLICKUP_MCP_RAIZ: raiz } }),
  });
  return { ok: r.status === 0, saida: `${r.stderr ?? ''}${r.stdout ?? ''}` };
}

describe('a guarda de template (§5.1)', () => {
  /**
   * A violação é plantada numa RAIZ TEMPORÁRIA, não em `templates/` deste repo.
   * O motivo é concreto e foi um defeito antes de ser comentário: os arquivos de
   * teste rodam em paralelo, e um `zz-plantado.yaml` em `templates/` reprovava o
   * `listar_templates` de outro arquivo no meio da execução. `CLICKUP_MCP_RAIZ`
   * existe exatamente para isto — e cobre `selos/` e `templates/` juntos.
   */
  let raiz: string;

  beforeEach(() => {
    raiz = mkdtempSync(join(tmpdir(), 'clickup-mcp-guarda-'));
    cpSync(join(RAIZ, 'templates'), join(raiz, 'templates'), { recursive: true });
    cpSync(join(RAIZ, 'selos'), join(raiz, 'selos'), { recursive: true });
    cpSync(join(RAIZ, 'schema'), join(raiz, 'schema'), { recursive: true });
  });

  afterEach(() => rmSync(raiz, { recursive: true, force: true }));

  const plantar = (conteudo: string) => writeFileSync(join(raiz, 'templates', 'zz-plantado.yaml'), conteudo);

  it('passa nos 5 templates e no cadastro deste repo, sem raiz temporária', () => {
    const r = rodarTs('check-templates.mts');
    expect(r.ok, r.saida).toBe(true);
    expect(r.saida).toMatch(/5 template\(s\) montam plano/);
  });

  it('reprova template sem a seção list', () => {
    plantar('tasks:\n  - name: T\n');
    const r = rodarTs('check-templates.mts', raiz);
    expect(r.ok).toBe(false);
    expect(r.saida).toMatch(/zz-plantado/);
    expect(r.saida).toMatch(/seção 'list'/);
  });

  it('reprova {{dia}} FORA de uma tarefa com repeat — é o ponto do "exemplo" em cada variável', () => {
    // `dia` e `n` não são preenchidas de propósito: é isso que faz uso fora de
    // `repeat` continuar dando erro, em vez de passar com valor inventado.
    plantar('list:\n  name: Lista\ntasks:\n  - name: Post do dia {{dia}}\n');
    const r = rodarTs('check-templates.mts', raiz);
    expect(r.ok).toBe(false);
    expect(r.saida).toMatch(/variável 'dia' não informada/);
  });

  it('reprova statuses sem closed', () => {
    plantar('list:\n  name: L\nstatuses:\n  - {name: a, type: open}\n');
    const r = rodarTs('check-templates.mts', raiz);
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

  /**
   * As duas regras do ▲1. A segunda é a que importa: sem ela, a primeira seria
   * teatro — o núcleo continuaria dependendo de env, só que pela porta dos
   * fundos, que é exatamente como `destino.ts`, `manutencao.ts` e os dois
   * `arquivo.ts` dependiam dela sem citá-la.
   */
  it('check-core-puro reprova process.env dentro de core/ (▲1)', () => {
    appendFileSync(ALVO, "\nconst r = process.env['CLICKUP_RATE_LIMIT'];\n");
    const r = rodar('check-core-puro.mjs');
    expect(r.ok).toBe(false);
    expect(r.saida).toMatch(/process\.env/);
    expect(r.saida).toMatch(/Ambiente/);
  });

  it('check-core-puro reprova import de lib/config dentro de core/ (▲1)', () => {
    appendFileSync(ALVO, "\nimport { raizDoRepo } from '../lib/config.ts';\n");
    const r = rodar('check-core-puro.mjs');
    expect(r.ok).toBe(false);
    expect(r.saida).toMatch(/lib\/config\.ts/);
  });

  it('nenhuma guarda confunde prosa com código: `pk_` em comentário passa', () => {
    appendFileSync(ALVO, '\n// o token tem a forma pk_<id>_<segredo> e nunca aparece aqui\n');
    expect(rodar('check-sem-segredo.mjs').ok).toBe(true);
  });
});
