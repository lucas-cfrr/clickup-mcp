/**
 * Tarefa 1.3 (**▲5** do plano): a camada git do cadastro.
 *
 * Duas coisas que o escopo não diz e que mordem:
 *
 * 1. **Não há `git fetch` no caminho de leitura.** Rede silenciosa é lenta, e
 *    pode pedir credencial em `stdin` — num servidor stdio isso **travaria o
 *    processo**, porque `stdin` é o canal JSON-RPC. Então o aviso é "atrás do
 *    remoto **na última vez que você buscou**", com a data da busca. Por garantia,
 *    todo comando roda com `GIT_TERMINAL_PROMPT=0`.
 * 2. **`push` é do humano, não da ferramenta** (§4.4). Não existe método de push
 *    aqui, e isso é a implementação da decisão, não um esquecimento.
 *
 * A camada vai atrás de uma interface para que a suíte use um repositório
 * temporário **de verdade**, não mock: o que se quer provar é o comportamento do
 * git, e um mock provaria o comportamento do mock.
 */
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Ambiente } from '../ambiente.ts';
import { ErroEsperado } from '../erros.ts';

export interface EstadoDoRemoto {
  /** A branch não rastreia nada: não há do que estar atrás. */
  readonly semRemoto: boolean;
  /** Commits que o remoto tem e este clone não — **desde a última busca**. */
  readonly atras: number;
  /** Commits locais que ninguém mais tem: a grade ainda não é a mesma para todos. */
  readonly aFrente: number;
  /** Quando foi a última busca, em ISO. `undefined` = nunca buscou neste clone. */
  readonly buscadoEm: string | undefined;
}

export interface GitSelos {
  /** O cadastro está modificado e não commitado? */
  estaSujo(): boolean;
  atrasDoRemoto(): EstadoDoRemoto;
  /** Commita **só** o cadastro, e devolve o sha. Nunca dá `push`. */
  commitar(mensagem: string): string;
}

/** O caminho do cadastro relativo à raiz do repo — é o que vai no `git commit --`. */
export const CAMINHO_RELATIVO_DO_CADASTRO = 'selos/selos.yaml';

export function gitDosSelos(
  ambiente: Ambiente,
  caminhoRelativo: string = CAMINHO_RELATIVO_DO_CADASTRO,
): GitSelos {
  const raiz = ambiente.raiz;

  // `GIT_DIR`/`GIT_WORK_TREE` herdados apontariam para OUTRO repositório e o `-C`
  // não os sobrepõe — então saem do ambiente. (Zerá-los com string vazia não
  // serve: git as trata como definidas, e todo comando falha.)
  //
  // O ambiente herdado vem em `Ambiente.envDoProcesso` e não de `process.env`:
  // qual ambiente o processo filho vê é decisão da borda (▲1), e foi exatamente
  // um `GIT_DIR` herdado que custou a tarefa 1.3.
  const env = { ...ambiente.envDoProcesso };
  delete env['GIT_DIR'];
  delete env['GIT_WORK_TREE'];
  delete env['GIT_INDEX_FILE'];

  function git(...argumentos: readonly string[]): string {
    try {
      return execFileSync('git', ['-C', raiz, ...argumentos], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...env,
          // Sem prompt de credencial: em stdio, pedir senha travaria o processo.
          GIT_TERMINAL_PROMPT: '0',
          // Leitura não deve escrever lock no índice.
          GIT_OPTIONAL_LOCKS: '0',
          // Saída estável para parsear.
          LC_ALL: 'C',
        },
      });
    } catch (erro) {
      const detalhe = erro instanceof Error ? erro.message : String(erro);
      throw new ErroEsperado(
        `o comando git falhou em ${raiz}: git ${argumentos.join(' ')}`,
        `A saída foi: ${detalhe.split('\n').slice(0, 3).join(' ')}`,
      );
    }
  }

  function tentar(...argumentos: readonly string[]): string | undefined {
    try {
      return git(...argumentos);
    } catch {
      return undefined;
    }
  }

  return {
    estaSujo(): boolean {
      return git('status', '--porcelain', '--', caminhoRelativo).trim() !== '';
    },

    atrasDoRemoto(): EstadoDoRemoto {
      const upstream = tentar('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}');
      if (upstream === undefined) {
        return { semRemoto: true, atras: 0, aFrente: 0, buscadoEm: undefined };
      }

      // `--left-right --count A...B` devolve "atrás<TAB>à frente". Nenhuma rede.
      const contagem = git('rev-list', '--left-right', '--count', '@{u}...HEAD').trim().split(/\s+/);
      const atras = Number(contagem[0] ?? 0);
      const aFrente = Number(contagem[1] ?? 0);

      let buscadoEm: string | undefined;
      // `--git-path` devolve caminho relativo à RAIZ do repo, não ao cwd deste
      // processo — e sem o `resolve` abaixo o `stat` cairia no `.git` de quem
      // chamou, devolvendo a data de busca do repositório errado.
      const caminhoDoFetch = tentar('rev-parse', '--git-path', 'FETCH_HEAD')?.trim();
      if (caminhoDoFetch) {
        try {
          buscadoEm = statSync(resolve(raiz, caminhoDoFetch)).mtime.toISOString();
        } catch {
          buscadoEm = undefined;
        }
      }

      return { semRemoto: false, atras, aFrente, buscadoEm };
    },

    commitar(mensagem: string): string {
      // `commit -- <caminho>` commita só este arquivo, mesmo que haja outra coisa
      // no índice: um delta de selo nunca deve carregar código de carona.
      git('commit', '--quiet', '-m', mensagem, '--', caminhoRelativo);
      return git('rev-parse', 'HEAD').trim();
    },
  };
}
