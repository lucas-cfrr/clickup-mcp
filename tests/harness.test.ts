import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * `scripts/` é JavaScript sem tipos, e de propósito: ele é o dono das regras
 * porque **produto não depende de ferramenta de quem edita** (o harness importa
 * de lá, nunca o contrário). Então o tipo entra à mão, aqui na fronteira — como
 * todo `as` deste repo, na borda e não no meio.
 */
const { pushEmRamoProtegido } = (await import(
  new URL('../scripts/regras-de-guarda.mjs', import.meta.url).href
)) as {
  pushEmRamoProtegido: (comando: string, ramoAtual: string) => string | undefined;
};

/**
 * Meta-teste do harness de `.claude/`, no mesmo espírito de `guardas.test.ts`:
 * **guarda que não reprova é pior que guarda nenhuma**, porque dá a sensação de
 * estar protegido. Um hook silencioso é indistinguível de um hook que passou —
 * e é por isso que o caminho feliz também é asserção aqui, não só a recusa.
 *
 * Não sobe o Claude Code: monta o payload que ele manda no stdin
 * (`{tool_name, tool_input}`), roda o hook por `spawnSync` e lê o JSON da
 * resposta. O contrato testado é o do hook, que é onde o defeito moraria.
 */
const RAIZ = new URL('..', import.meta.url).pathname;

interface Resposta {
  readonly hookSpecificOutput?: {
    readonly permissionDecision?: string;
    readonly permissionDecisionReason?: string;
    readonly additionalContext?: string;
  };
}

function rodarHook(hook: string, payload: unknown): Resposta {
  const r = spawnSync(process.execPath, [join('.claude', 'hooks', hook)], {
    cwd: RAIZ,
    encoding: 'utf8',
    input: JSON.stringify(payload),
  });
  expect(r.status, `o hook ${hook} morreu: ${r.stderr}`).toBe(0);
  const saida = (r.stdout ?? '').trim();
  return saida ? (JSON.parse(saida) as Resposta) : {};
}

const aoEscrever = (file_path: string, content: string): Resposta =>
  rodarHook('antes-de-escrever.mjs', { tool_name: 'Write', tool_input: { file_path, content } });

const aoRodar = (command: string): Resposta =>
  rodarHook('antes-de-rodar.mjs', { tool_name: 'Bash', tool_input: { command } });

const recusa = (r: Resposta): string | undefined =>
  r.hookSpecificOutput?.permissionDecision === 'deny'
    ? r.hookSpecificOutput.permissionDecisionReason
    : undefined;

describe('antes-de-escrever recusa as quatro armadilhas', () => {
  it('golden file não se edita — reformatar é apagar a especificação', () => {
    expect(recusa(aoEscrever('tests/golden/sprint-realpolitik.json', '{}'))).toMatch(/BYTE-EXATA/);
  });

  it('console.log em src/ é a armadilha 1', () => {
    expect(recusa(aoEscrever('src/mcp/server.ts', 'console.log(1);'))).toMatch(/protocolo JSON-RPC/);
  });

  it('process.stdout.write em src/ também', () => {
    expect(recusa(aoEscrever('src/mcp/tools/selos.ts', 'process.stdout.write("x");'))).toBeDefined();
  });

  it('o núcleo não importa a SDK do MCP', () => {
    const r = aoEscrever('src/core/aplicar.ts', "import x from '@modelcontextprotocol/server';");
    expect(recusa(r)).toMatch(/não conhece o protocolo/);
  });

  it('o núcleo não lê o ambiente, nem por process.env nem por lib/config (▲1)', () => {
    const porEnv = aoEscrever('src/core/plano/destino.ts', "const x = process.env['CLICKUP_TOKEN'];");
    expect(recusa(porEnv)).toMatch(/Ambiente/);
    const porConfig = aoEscrever(
      'src/core/selos/arquivo.ts',
      "import { raizDoRepo } from '../../lib/config.ts';",
    );
    expect(recusa(porConfig)).toMatch(/Ambiente/);
  });

  it('o logger sem destination(2) cai no default do pino, que é stdout', () => {
    expect(recusa(aoEscrever('src/lib/logger.ts', 'export const log = pino();'))).toMatch(/destination\(2\)/);
  });

  it('alteração de schema com prefixo NNN_ em vez de data', () => {
    expect(recusa(aoEscrever('schema/alteracoes/001_novo.sql', 'select 1;'))).toMatch(/AAAA-MM-DD/);
  });

  it('token em arquivo versionado — em qualquer caminho, inclusive no README', () => {
    // Montado em pedaços de propósito: um token com a FORMA de token escrito aqui
    // reprovaria `check-sem-segredo.mjs`, que varre todo arquivo versionado.
    const comCara = `pk_1234567_${'A'.repeat(20)}`;
    const r = aoEscrever('README.md', `CLICKUP_TOKEN=${comCara}`);
    expect(recusa(r)).toMatch(/token do ClickUp/);
  });

  it('o TZ pinado não se troca — em UTC a paridade reprova com cara de bug de cálculo', () => {
    const r = aoEscrever('vitest.config.ts', "process.env.TZ = 'UTC';");
    expect(recusa(r)).toMatch(/America\/Sao_Paulo/);
  });

  it('linha de selo com menos de 3 caracteres atribuiria o template inteiro', () => {
    const yaml = 'logos:\n  nome: Logos\n  grade:\n    A:\n      - { id: 1, nome: X }\n';
    expect(recusa(aoEscrever('selos/selos.yaml', yaml))).toMatch(/CONTÉM/);
  });
});

describe('antes-de-escrever deixa passar o trabalho legítimo', () => {
  it('código normal no núcleo passa', () => {
    expect(recusa(aoEscrever('src/core/plano/custo.ts', 'export const RITMO = 85;'))).toBeUndefined();
  });

  it('console.error passa: ele escreve em stderr', () => {
    expect(recusa(aoEscrever('src/mcp/server.ts', 'console.error("falhou");'))).toBeUndefined();
  });

  it('a prosa que EXPLICA a armadilha passa — senão a guarda reprovaria a documentação de si mesma', () => {
    const r = aoEscrever('src/mcp/server.ts', '// um console.log aqui corrompe o JSON-RPC');
    expect(recusa(r)).toBeUndefined();
  });

  it('`pk_` em prosa passa: a guarda procura a FORMA do token, não a substring', () => {
    const r = aoEscrever('README.md', 'o token tem a forma pk_<id>_<segredo> e nunca aparece aqui');
    expect(recusa(r)).toBeUndefined();
  });

  it('linha de selo com 3 caracteres ou mais passa', () => {
    const yaml = 'logos:\n  nome: Logos\n  grade:\n    Copy:\n      - { id: 1, nome: X }\n';
    expect(recusa(aoEscrever('selos/selos.yaml', yaml))).toBeUndefined();
  });
});

describe('antes-de-rodar recusa o comando que desfaz uma decisão', () => {
  it('o push no ramo principal é do humano, não da ferramenta', () => {
    expect(recusa(aoRodar('git push origin master'))).toMatch(/é seu, não da ferramenta/);
    expect(recusa(aoRodar('git push origin main'))).toMatch(/é seu, não da ferramenta/);
  });

  it('e o ramo principal não precisa ser nomeado para a recusa valer', () => {
    // As três formas que alcançam o principal sem escrever "master" como destino
    // óbvio: pelo `HEAD`, apagando o ramo remoto, e levando todos os refs.
    expect(recusa(aoRodar('git push origin HEAD:master'))).toMatch(/chega em `master`/);
    expect(recusa(aoRodar('git push origin :main'))).toMatch(/chega em `main`/);
    expect(recusa(aoRodar('git push --mirror origin'))).toMatch(/TODOS os ramos/);
    expect(recusa(aoRodar('git push --force origin refs/heads/master'))).toMatch(/chega em `master`/);
  });

  it('--no-verify é desligar a guarda para o commit passar', () => {
    expect(recusa(aoRodar('git commit --no-verify -m "x: y"'))).toMatch(/desliga a guarda/);
  });

  it('TZ diferente do pinado na suíte', () => {
    expect(recusa(aoRodar('TZ=UTC pnpm test'))).toMatch(/meio-dia/);
  });

  it('formatador em tests/golden/', () => {
    expect(recusa(aoRodar('oxfmt tests/golden/'))).toMatch(/byte-exata/);
  });

  it('DELETE nas tabelas de registro', () => {
    expect(recusa(aoRodar('sqlite3 d.db "DELETE FROM execucoes"'))).toMatch(/procedência perdida/);
  });

  it('assunto de commit fora do formato do repo', () => {
    expect(recusa(aoRodar('git commit -m "Add the harness"'))).toMatch(/escopo: /);
  });
});

describe('antes-de-rodar deixa passar o trabalho legítimo', () => {
  it('as guardas e a suíte passam', () => {
    expect(recusa(aoRodar('pnpm check'))).toBeUndefined();
    expect(recusa(aoRodar('pnpm test'))).toBeUndefined();
  });

  it('commit no formato do repo passa', () => {
    const r = aoRodar('git commit -m "selo(logos): + Kevin em Design"');
    expect(recusa(r)).toBeUndefined();
  });

  it('`rm -rf` em node_modules e em /tmp passa; fora deles, não', () => {
    expect(recusa(aoRodar('rm -rf node_modules'))).toBeUndefined();
    expect(recusa(aoRodar('rm -rf /tmp/x/y'))).toBeUndefined();
    expect(recusa(aoRodar('rm -rf selos'))).toBeDefined();
  });

  it('push em ramo de trabalho passa — é o que a revisão de 30/10/2026 liberou', () => {
    // O que a decisão protege é o ramo principal, não o ato de empurrar: sem
    // isto, todo trabalho de branch terminava em duas linhas copiadas à mão.
    expect(recusa(aoRodar('git push -u origin fase-4d/cobrar-tarefa-vencida'))).toBeUndefined();
    expect(recusa(aoRodar('git push origin HEAD:fase-4d/cobrar-tarefa-vencida'))).toBeUndefined();
  });
});

/**
 * A parte **pura** da regra do push, exercitada sem o hook: aqui o ramo atual
 * entra como argumento, e é o único jeito de afirmar o caso "sem refspec" nos
 * dois lados — no hook ele depende do ramo em que a suíte está rodando, que
 * muda de uma máquina para outra.
 */
describe('pushEmRamoProtegido', () => {
  it('sem refspec, quem decide é o ramo atual', () => {
    expect(pushEmRamoProtegido('git push', 'master')).toMatch(/o ramo atual é `master`/);
    expect(pushEmRamoProtegido('git push origin', 'main')).toMatch(/o ramo atual é `main`/);
    expect(pushEmRamoProtegido('git push', 'fase-4d/x')).toBeUndefined();
  });

  it('`HEAD` como destino é o ramo atual', () => {
    expect(pushEmRamoProtegido('git push origin HEAD', 'master')).toMatch(/chega em `master`/);
    expect(pushEmRamoProtegido('git push origin HEAD', 'fase/x')).toBeUndefined();
  });

  it('comando que não é push não é assunto desta regra', () => {
    expect(pushEmRamoProtegido('git commit -m "x: y"', 'master')).toBeUndefined();
    expect(pushEmRamoProtegido('pnpm test', 'master')).toBeUndefined();
  });

  it('ramo desconhecido não recusa: recusar por não ter conseguido ler é recusar sem motivo', () => {
    expect(pushEmRamoProtegido('git push', '')).toBeUndefined();
  });
});

describe('inicio-de-sessao diz o que muda, não o que está escrito', () => {
  it('injeta as quatro armadilhas e o branch', () => {
    const r = rodarHook('inicio-de-sessao.mjs', {});
    const contexto = r.hookSpecificOutput?.additionalContext ?? '';
    expect(contexto).toMatch(/stdout pertence ao protocolo/);
    expect(contexto).toMatch(/TZ=America\/Sao_Paulo/);
    expect(contexto).toMatch(/Branch: /);
  });
});

/**
 * Os dois hooks que não recusam nada também precisam ser EXECUTADOS por algum
 * teste. Eles não estão em `src/`, `scripts/` nem `tests/`, então o `lint` e o
 * `typecheck` não os olham: sem isto, um erro de sintaxe em `.claude/hooks/`
 * só apareceria como "hook falhou" numa sessão de alguém, meses depois.
 */
describe('os hooks que não bloqueiam rodam', () => {
  /**
   * O caminho é `docs/copias.md` e não um arquivo de `src/`, e o motivo foi um
   * defeito antes de ser comentário: `guardas.test.ts` planta `console.log` e
   * import da SDK em `src/core/erros.ts`, os arquivos de teste rodam em paralelo,
   * e este hook roda a guarda sobre o repo COMO ELE ESTÁ — então ele via a
   * violação do outro arquivo e reprovava. Em `docs/copias.md` o despacho ainda
   * é exercitado (`check-copias` + `check-segredo`), e nenhum outro teste mexe lá.
   */
  it('depois-de-escrever roda a guarda do caminho e não reprova o repo limpo', () => {
    const r = spawnSync(process.execPath, [join('.claude', 'hooks', 'depois-de-escrever.mjs')], {
      cwd: RAIZ,
      encoding: 'utf8',
      input: JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: 'docs/copias.md' } }),
    });
    expect(r.status, r.stderr).toBe(0);
    // Silêncio é o caminho feliz: o hook só fala quando a guarda reprova.
    expect((r.stdout ?? '').trim()).toBe('');
  });

  // Este só afirma que o script RODA e termina: o veredito dele depende do repo
  // inteiro, que o teste vizinho mexe de propósito.
  it('ao-parar roda o portão e termina com veredito, sem morrer', () => {
    const r = spawnSync(process.execPath, [join('.claude', 'hooks', 'ao-parar.mjs')], {
      cwd: RAIZ,
      encoding: 'utf8',
      input: '{}',
    });
    expect([0, 2], `saiu ${r.status}: ${r.stderr}`).toContain(r.status);
  });
});
