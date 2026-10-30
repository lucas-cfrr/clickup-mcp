import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Ambiente } from '../src/core/ambiente.ts';
import { RITMO_PADRAO } from '../src/core/clickup/balde.ts';
import { ONDE_POR_O_TOKEN, SPACE_DE_TESTES } from '../src/lib/config.ts';
import { aplicarAlteracoes, aplicarSchema } from '../src/lib/db.ts';

/**
 * O `Ambiente` da suíte (▲1). Antes disto cada teste passava um `caminho` solto
 * para cada função da cadeia — e **esquecer um** fazia o teste ler o cadastro de
 * verdade em `selos/selos.yaml` e passar. Agora o tipo não deixa esquecer: quem
 * precisa do cadastro recebe um `Ambiente`, e aqui ele é montado por inteiro.
 *
 * O padrão aponta para a raiz DESTE repo, que é o que a paridade e os goldens
 * querem; quem testa escrita sobrescreve `caminhoDoCadastro` com um temporário.
 */
export function ambienteDeTeste(partes: Partial<Ambiente> = {}): Ambiente {
  const raiz = partes.raiz ?? resolve(import.meta.dirname, '..');
  return {
    raiz,
    caminhoDoCadastro: join(raiz, 'selos', 'selos.yaml'),
    diretorioDeTemplates: join(raiz, 'templates'),
    caminhoDoBanco: join(tmpdir(), 'clickup-mcp-sem-banco.db'),
    diretorioDeBackups: join(tmpdir(), 'clickup-mcp-sem-backups'),
    escopoDeEscrita: [{ tipo: 'space', id: SPACE_DE_TESTES }],
    ritmoPorMinuto: RITMO_PADRAO,
    ondePorOToken: ONDE_POR_O_TOKEN,
    envDoProcesso: process.env,
    ...partes,
  };
}

/**
 * Banco de teste: arquivo temporário POR TESTE, e o bootstrap **recusa** caminho
 * fora de `tmp` (§9.3). A regra existe porque um caminho errado num teste
 * apagaria o registro de execução de verdade — e aqui é mais fácil de garantir
 * que no v2: não há host remoto a confundir.
 */
export function bancoDeTeste(): { db: DatabaseSync; caminho: string; fechar: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-teste-'));
  const caminho = join(dir, 'dados.db');

  const real = resolve(caminho);
  const temp = resolve(tmpdir());
  if (!real.startsWith(temp)) {
    throw new Error(`teste tentou abrir banco fora de tmp: ${real}`);
  }

  const db = new DatabaseSync(caminho);

  // Os MESMOS pragmas da abertura de produção (`src/lib/db.ts`), com UMA troca
  // deliberada: `synchronous = OFF` em vez de `FULL`. O motivo é medido — com
  // `FULL` cada `registro.item()` paga um fsync, e um plano de 125 nós custava
  // ~2 s de disco num teste com teto de 5 s. Sob a paralelização da suíte no CI
  // isso estourava o teto, e o sintoma ("timeout") não dizia nada sobre disco.
  // Durabilidade contra queda de energia é a única coisa que o `FULL` compra, e
  // é exatamente o que nenhum teste afirma: o banco nasce em `mkdtemp` e morre
  // no `fechar()`. O resto fica igual ao de produção de propósito — `WAL` não é
  // detalhe, porque é sob WAL que o `BEGIN IMMEDIATE` da trava e do balde se
  // comporta como vai se comportar na máquina de quem usa.
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA synchronous = OFF');

  aplicarSchema(db);
  // E as alterações, como na abertura de produção — com `bancoNovo: true`, que é
  // o que este banco é: acabou de nascer do `schema.sql`, e então as alterações
  // são marcadas sem executar. Rodá-las aqui seria exercitar um caminho que
  // nenhuma máquina de verdade percorre.
  aplicarAlteracoes(db, { bancoNovo: true });

  return {
    db,
    caminho,
    fechar: () => {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export const AGORA = '2026-10-23T12:00:00.000Z';

export function inserirExecucao(db: DatabaseSync, campos: Partial<Record<string, unknown>> = {}): number {
  const base = {
    template: 'posts-instagram',
    template_sha: 'a'.repeat(64),
    selo: 'logos',
    vars: '{"selo":{"valor":"logos","origem":"argumento"}}',
    plan_hash: 'b'.repeat(64),
    destino: 'space:90177957205',
    dry_run: 1,
    token_fp: 'pk_…abc123def456',
    host: 'claude-code',
    so_usuario: 'lucas',
    status: 'planejada',
    requisicoes: 0,
    criada_em: AGORA,
    ...campos,
  };
  const colunas = Object.keys(base).join(', ');
  const valores = Object.keys(base)
    .map(() => '?')
    .join(', ');
  const stmt = db.prepare(`INSERT INTO execucoes (${colunas}) VALUES (${valores})`);
  const r = stmt.run(...(Object.values(base) as never[]));
  return Number(r.lastInsertRowid);
}

/**
 * Uma linha de `cobrancas` (fase 4d), no molde do `inserirExecucao`.
 *
 * Existe para o teto de "uma cobrança por tarefa" poder ser exercitado sem
 * passar pela ferramenta: é o registro de ontem, que faz a tarefa aparecer como
 * pulada hoje.
 */
export function inserirCobranca(db: DatabaseSync, campos: Partial<Record<string, unknown>> = {}): number {
  const base = {
    task_id: 'abc123',
    space_id: '90177957205',
    selo: 'teste',
    pessoas: '[101]',
    venceu_em: '2026-10-01',
    dias_vencida: 29,
    comment_id: 'c-1',
    http: 200,
    estado: 'ok',
    mencao_resolvida: 1,
    erro: null,
    token_fp: 'pk_…abc123def456',
    at: AGORA,
    ...campos,
  };
  const colunas = Object.keys(base).join(', ');
  const valores = Object.keys(base)
    .map(() => '?')
    .join(', ');
  const r = db
    .prepare(`INSERT INTO cobrancas (${colunas}) VALUES (${valores})`)
    .run(...(Object.values(base) as never[]));
  return Number(r.lastInsertRowid);
}
