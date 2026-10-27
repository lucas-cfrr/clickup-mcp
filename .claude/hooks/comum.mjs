/**
 * O que os hooks compartilham: ler o JSON do stdin, achar o caminho e o texto
 * que o agente quer escrever, e responder no formato que o Claude Code entende.
 *
 * Uma ressalva que vale escrever, porque este repo tem uma armadilha com o nome
 * parecido: aqui o `stdout` **é** o canal de resposta do hook, e escrever nele é
 * o certo. A armadilha 1 (`stdout` pertence ao protocolo JSON-RPC) vale para
 * `src/`, que é o servidor MCP — e é por isso que `check-sem-stdout.mjs` varre
 * `src/` e não `.claude/`.
 */
import { relative, resolve } from 'node:path';

export const RAIZ = resolve(new URL('../..', import.meta.url).pathname);

/** O JSON que o Claude Code manda no stdin. Payload ilegível não vira recusa: vira hook inerte. */
export async function entrada() {
  const pedacos = [];
  for await (const pedaco of process.stdin) pedacos.push(pedaco);
  try {
    return JSON.parse(Buffer.concat(pedacos).toString('utf8') || '{}');
  } catch {
    return {};
  }
}

/** O caminho do arquivo, sempre relativo à raiz do repo e com `/` — é assim que as regras falam. */
export function caminhoRelativo(entradaDaFerramenta) {
  const bruto = entradaDaFerramenta?.file_path ?? entradaDaFerramenta?.notebook_path ?? '';
  if (!bruto) return '';
  const curto = bruto.startsWith('/') ? relative(RAIZ, bruto) : bruto;
  return curto.split('\\').join('/');
}

/**
 * O texto que vai ENTRAR no arquivo.
 *
 * `Write` manda o arquivo inteiro em `content`; `Edit` manda só o pedaço novo em
 * `new_string`. Olhar o pedaço novo é de propósito: o hook julga o que está
 * sendo acrescentado, não o que já estava lá — do contrário, uma troca de
 * espaço em `src/mcp/server.ts` seria recusada por um `console.log` que já
 * existe e que a guarda do CI já pega.
 */
export function textoEscrito(entradaDaFerramenta) {
  const partes = [
    entradaDaFerramenta?.content,
    entradaDaFerramenta?.new_string,
    entradaDaFerramenta?.new_source,
    ...(entradaDaFerramenta?.edits ?? []).map((e) => e?.new_string),
  ];
  return partes.filter((p) => typeof p === 'string').join('\n');
}

/** Recusa, com a frase que diz o porquê — a frase é o produto do hook, não o veredito. */
export function recusar(motivo) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: motivo,
      },
    }),
  );
  process.exit(0);
}

/** Cala e deixa passar: o caminho feliz é silencioso, senão o hook vira ruído. */
export function passar() {
  process.exit(0);
}

/** Contexto para o modelo ler no mesmo turno, sem bloquear nada. */
export function contar(evento, texto) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: evento, additionalContext: texto },
      suppressOutput: true,
    }),
  );
  process.exit(0);
}
