/**
 * **▲1 do `docs/DIVIDA-TECNICA.md`: o ambiente é resolvido na BORDA e passado
 * adiante.** Nenhuma função de `src/core/` lê `process.env`, e a guarda
 * `pnpm check:core` reprova quem tentar — direta (`process.env`) ou
 * indiretamente (importando `src/lib/config.ts`, que é quem lê).
 *
 * O motivo não é pureza por estética. Eram dois sintomas concretos:
 *
 * 1. **Dez parâmetros opcionais costurados pela cadeia** — `lerSelos(caminho?)`,
 *    `conferirSelos({caminho})`, `Comum.caminho` nos quatro deltas… — que eram
 *    um objeto de configuração injetado, disfarçado. Esquecido em **um** deles, o
 *    teste lia o cadastro **de verdade** em vez do temporário, e passava.
 * 2. Função cujo resultado depende de env é função que o MCP App da fase 4
 *    chamaria com outro ambiente sem ninguém perceber.
 *
 * Os caminhos vêm **já resolvidos**: quem recebe um `Ambiente` não recalcula
 * nada, e por isso não há como dois chamadores discordarem de onde o cadastro
 * mora. `envDoProcesso` está aqui porque o git precisa de um ambiente para o
 * processo filho, e esse ambiente é decisão da borda — foi um `GIT_DIR` herdado
 * apontando para outro repositório que custou a tarefa 1.3 (§4.4).
 */
import type { Destino } from './plano/destino.ts';

export interface Ambiente {
  /** A raiz do repo, de onde saem `selos/` e `templates/` (B1b). */
  readonly raiz: string;
  /** `<raiz>/selos/selos.yaml`, já montado. */
  readonly caminhoDoCadastro: string;
  /** `<raiz>/templates`, já montado. */
  readonly diretorioDeTemplates: string;
  readonly caminhoDoBanco: string;
  readonly diretorioDeBackups: string;
  /** A allowlist de escrita (§7.2), já parseada e validada. */
  readonly escopoDeEscrita: readonly Destino[];
  /** Requisições por minuto que o balde sustenta, já validado contra o teto. */
  readonly ritmoPorMinuto: number;
  /** A frase de §2.3, que toda recusa de escrita repete — tem o caminho dentro. */
  readonly ondePorOToken: string;
  /** O ambiente do processo, para quem precisa gerar o de um filho (o git). */
  readonly envDoProcesso: Readonly<Record<string, string | undefined>>;
}
