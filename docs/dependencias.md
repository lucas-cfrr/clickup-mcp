# Dependências, com justificativa

Toda dependência tem uma linha aqui, com **motivo**, **alternativa descartada** e **data** (§9.3).
A regra vem do incidente de supply-chain de 20/08/2026, e o que ela compra não é segurança por si:
é a conversa acontecer **antes** do `pnpm add`, e o lockfile ser commitado com `--frozen-lockfile`
no CI.

## Tempo de execução

| Pacote | Versão | Motivo | Alternativa descartada | Data |
|---|---|---|---|---|
| `@modelcontextprotocol/server` | `2.3.1` | O servidor MCP. Linha 2.x porque é a que o `ext-apps` 2.x exige, e este repo é novo | `@modelcontextprotocol/sdk` 1.x (o que o `slack-bot` usa) + `ext-apps@1.7.5`: funciona, mas é a linha em que a extensão **não** evolui | 23/10/2026 |
| `@modelcontextprotocol/core` | `2.3.1` | Par obrigatório do `server` na linha 2.x | — | 23/10/2026 |
| `zod` | `~4.3.6` | Validação de entrada de ferramenta e do `selos.yaml`/templates. Satisfaz o peer `^4.2.0` do `ext-apps` | — | 23/10/2026 |
| `pino` | `^10.3.1` | Log estruturado **em `stderr`** (§2.2). Mesmo pacote do `parking` | `console.error` cru: perde nível, redação de segredo e campo estruturado | 23/10/2026 |
| `yaml` | `^2.9.1` | **Document API**: preserva comentário e âncora numa escrita de delta (§4.4, §5.1) | `js-yaml`: reserializa e **apaga** o comentário de uso e as âncoras `&lp`/`*lp` dos templates | 23/10/2026 |

Banco de dados: **`node:sqlite` (`DatabaseSync`)**, módulo embutido do Node — zero dependência. É o
que o `parking` usa. HTTP: **`fetch` nativo**, num ponto único (`src/core/clickup/client.ts`).
Nenhum `axios`, nenhum ORM, nenhum Express, nenhuma biblioteca de IdP.

## Desenvolvimento

| Pacote | Versão | Motivo | Data |
|---|---|---|---|
| `typescript` | `^7.0.2` | A versão de 32 dos 33 `package.json` do `barca-db` | 23/10/2026 |
| `vitest` | `^4.1.11` | A do `parking`. A 5.0 existe; o caret não sobe de major de propósito | 23/10/2026 |
| `oxlint` | `^1.89.0` | Linter do `barca-db` | 23/10/2026 |
| `oxfmt` | `0.74.0` | Formatador — **substitui o `biome`**, ver abaixo | 23/10/2026 |
| `pino-pretty` | `^13.1.3` | Log legível ao depurar. **Nunca em produção**: ele é o caso que o teste dinâmico de `stdout` existe para pegar | 23/10/2026 |
| `@types/node` | `^24.9.1` | Tipos do Node 24 instalado. A linha 26 existe, mas tipar acima do runtime esconde erro | 23/10/2026 |

## As duas divergências do §9.2 do escopo, com o motivo

**`oxfmt` em vez de `biome`.** O escopo pedia `oxlint` / `biome`, que é o par do `barca-db`. O
binário pré-compilado do `biome` **não roda nesta máquina**: é NixOS sem `nix-ld`, e o erro é
`Could not start dynamically linked executable`. O `oxlint` roda (é estático), e o `oxfmt` — o
formatador da mesma família `oxc` — também. Alternativas descartadas: `prettier` (puro JS, rodaria,
mas sai da família e é mais lento); `nix-ld`/`patchelf` para fazer o `biome` rodar (conserta a
máquina de uma pessoa, não o repo). Se o `biome` passar a rodar, voltar é trocar duas linhas de
`package.json` — `oxfmt --migrate=biome` existe para isso.

**`packageManager: pnpm@11.21.0` em vez de `11.7.0`.** É a versão instalada na máquina; a `11.7.0`
é o pin do `barca-db`, e os dois repos não compartilham lockfile. Fixar `11.7.0` faria o corepack
baixar outra versão a cada comando, sem ganho.
