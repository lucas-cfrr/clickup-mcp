# CLAUDE.md — contexto deste repo

## Quando ler este arquivo

Antes de mexer em `src/`, em `schema/`, nas guardas de `scripts/` ou nos golden files. O que está
aqui é o que **não se deduz do código**: as armadilhas e o porquê de decisões que, de fora, parecem
arbitrárias. O escopo inteiro está em [`docs/ESCOPO-V3.md`](docs/ESCOPO-V3.md) e a ordem de trabalho
em [`PLANO-IMPLEMENTACAO.md`](PLANO-IMPLEMENTACAO.md) — este arquivo não os repete.

## As quatro armadilhas

**1. `stdout` pertence ao protocolo.** Num servidor stdio, `stdout` é o canal JSON-RPC. Um
`console.log` solto corrompe a conversa com o host, e o sintoma não é um log a mais: é o servidor
caindo sem explicação, ou ferramenta que "desaparece". O log vai para `stderr`
(`src/lib/logger.ts`, com `pino.destination(2)` — **não** trocar por `pino()` sem argumento, cujo
default é `stdout`). Duas guardas: `pnpm check:stdout` e `tests/stdout-limpo.test.ts`.

**2. O casamento de linha do selo é por "contém", e isso é intencional.** `Copy` casa com `Copy`,
`Copywriting` **e** `Copy Combo`; `Design` casa com `Design` e `Redesign`. É o comportamento do
`assignments.py` de hoje e os 5 templates dependem dele — não "consertar". O que existe para
compensar é **visibilidade**: o plano lista, por tarefa, qual linha casou e quais pessoas entraram.
Por isso nome de linha com menos de 3 caracteres é **recusado**: uma linha `A` atribuiria aquelas
pessoas a todas as tarefas do template.

**3. A CSP das MCP Apps é deny-by-default.** O iframe nasce sem permissão para script, CSS ou fonte
externos. Daí: HTML de **arquivo único** (`vite-plugin-singlefile`), zero origem externa, e o app
**não faz `fetch` para nada** — todo dado entra por `ontoolresult` e `app.callServerTool()`. E
**nada de `ui.domain`**: não existe para servidor local stdio. (Fase 4.)

**4. As datas usam meio-dia local.** `toMs` combina a data com 12:00 **local** para o fuso não
deslocar o dia exibido no ClickUp. Consequência: os testes **só passam com `TZ=America/Sao_Paulo`**,
pinado em `vitest.config.ts` e no CI. Em `TZ=UTC` a paridade inteira reprova com sintoma de bug de
cálculo. `tests/fuso.test.ts` existe para que a falha diga a verdade.

## Idioma

**Prosa em pt-BR, identificador em inglês, e não os dois no mesmo arquivo.** A exceção, herdada do
`slack-bot` e que aqui vale dobrado: **nome e descrição de ferramenta MCP são prosa**, porque é o que
o modelo lê para decidir — e são lidos por modelos que não são o Claude (o produto roda em Claude
Code, Claude Desktop, Cursor, VS Code…). `applyTemplate()` em TS, `aplicar_template` como ferramenta.
Descrição vaga em `aplicar` custa escrita errada num host que não tem o nosso contexto.

## As fronteiras que têm guarda (e por quê)

| Regra | Guarda | Por que existe |
|---|---|---|
| Nada em `src/` escreve em `stdout` | `check:stdout` + teste dinâmico | Armadilha 1 |
| `src/core/` não conhece o protocolo | `check:core` | É o que garante que ferramenta e app chamem a **mesma** função, em vez de duas que divergem |
| Não há `DELETE` nas tabelas de registro | Gatilhos no `schema.sql` | Registro reescrito por acidente é procedência perdida. Exceção **única e declarada**: retenção de `chamadas` |
| Alteração de schema com prefixo de **data** | `check:migracoes` | `NNN_` colide quando duas pessoas abrem PR na mesma semana |
| Segredo nunca em arquivo rastreado | `check:segredo` | Procura a **forma** `pk_<dígitos>_<alfanum>`, não a substring `pk_` — senão reprovaria a própria documentação |
| Golden file nunca reformatado | `.prettierignore` + `tests/golden.test.ts` | Reformatar é apagar a especificação. Aconteceu em 23/10/2026 |

## O que NÃO existe aqui, de propósito

Servidor HTTP, porta de rede, login, sessão, papéis, cofre de token cifrado, e qualquer ferramenta
que receba ou devolva o token. Se a resposta para um problema parecer "subir um HTTP em localhost",
a resposta está errada: é voltar ao `ESCOPO-V2.md`, que a premissa de MCP local descartou.

Também não existe: ferramenta que **apague** algo no ClickUp, em nenhuma versão deste escopo.

## Onde o cadastro mora

`selos/selos.yaml` e `templates/*.yaml`, **em git, neste repo** (decisão B1 de 23/10/2026). O SQLite
guarda só o que é local e mutável: cache de membros, registro de execução, balde e trava. Consequência
operacional: a grade só é a mesma para todos **depois do `git pull`**, então os deltas commitam
(mensagem gerada, do tipo `selo(logos): + Kevin em Design`) e `conferir_selos` avisa quando o arquivo
está sujo ou atrás do remoto. **`push` é do humano, não da ferramenta.**

Por isso o `master` **não** trava push direto (B1c): o CI é obrigatório para mergear PR e roda também
em `push` no `master`, mas um delta de selo não precisa de PR para valer.
