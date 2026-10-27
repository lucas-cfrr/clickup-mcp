/**
 * O contexto que hoje depende de alguém abrir três arquivos.
 *
 * As quatro armadilhas estão no `CLAUDE.md` e são lidas — quando são. O que este
 * hook acrescenta é o que **muda**: em que branch a sessão começou, se a grade
 * de selo está suja ou atrás do remoto (a pergunta de `conferir_selos`, só que
 * antes de alguém pensar em perguntar) e se o teste de dez minutos que destrava
 * a fase 4 continua pendente.
 *
 * Não lista tarefa do plano: `PLANO-IMPLEMENTACAO.md` marca "feita" em prosa e
 * em tabela, e um parser de prosa erra com cara de autoridade. O ponteiro é
 * melhor que o palpite.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contar, RAIZ } from './comum.mjs';

const git = (...argumentos) =>
  (spawnSync('git', argumentos, { cwd: RAIZ, encoding: 'utf8' }).stdout ?? '').trim();

const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
const sujo = git('status', '--porcelain', '--', 'selos', 'templates');
const atras = git('rev-list', '--count', 'HEAD..@{upstream}');

const linhas = [
  'As quatro armadilhas deste repo (o porquê está no CLAUDE.md):',
  '  1. stdout pertence ao protocolo JSON-RPC — log vai para stderr, e há duas guardas.',
  '  2. O casamento de linha do selo é por "contém", e é intencional — por isso linha < 3 recusa.',
  '  3. A CSP das MCP Apps é deny-by-default — HTML de arquivo único, zero origem externa, sem fetch.',
  '  4. As datas usam meio-dia LOCAL — os testes só passam com TZ=America/Sao_Paulo.',
  '',
  `Branch: ${branch}${branch === 'master' ? ' (master não trava push, de propósito — B1c)' : ''}`,
];

if (sujo) {
  linhas.push(
    'A grade de selo/templates está SUJA no git:',
    ...sujo.split('\n').map((l) => `  ${l}`),
    '  → delta com arquivo sujo recusa, e o cadastro só vale para todos depois do push de um humano.',
  );
}
if (atras && atras !== '0') {
  linhas.push(`Este branch está ${atras} commit(s) atrás do remoto — a grade de alguém pode ser mais nova.`);
}

try {
  const leiame = readFileSync(join(RAIZ, 'README.md'), 'utf8');
  if (/\*\*Data do teste:\*\*\s*_\(pendente\)_/.test(leiame)) {
    linhas.push(
      'O teste de dez minutos (as dashes renderizam?) continua PENDENTE: é o B3, e ele bloqueia a',
      'fase 4 e só ela. Nada do núcleo depende dele.',
    );
  }
} catch {
  // README ausente não é assunto de um hook de contexto.
}

linhas.push('', 'Ordem de trabalho e caminho crítico: PLANO-IMPLEMENTACAO.md §9. Escopo: docs/ESCOPO-V3.md.');

contar('SessionStart', linhas.join('\n'));
