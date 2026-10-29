# CLAUDE.md — contexto deste repo

## Quando ler este arquivo

Antes de mexer em `src/`, em `schema/`, nas guardas de `scripts/` ou nos golden files. O que está
aqui é o que **não se deduz do código**: as armadilhas e o porquê de decisões que, de fora, parecem
arbitrárias. O escopo e a ordem de trabalho estão em [`PROJETO.md`](PROJETO.md) — Parte I o que o produto é,
Parte II em que ordem, com os ▲ no §P2. Este arquivo não os repete.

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

E duas coisas medidas no host em 27/10/2026, que economizam uma tarde cada. A primeira: **o texto que
chega ao app não é o mesmo nos dois caminhos.** Por `callServerTool` vem a prosa do `comoTexto` da
ferramenta; por `ontoolresult` vem o `structuredContent` serializado em JSON. Quem monta o bloco
encaminhado é o host. Então **view lê `estruturado()`**, e o texto fica para falha e depuração — uma
tela montada a partir do texto funciona no botão e mostra JSON cru na primeira abertura. (O §3.4 não
muda: lá o texto é o que vai para quem **não** tem app, e esse caminho não passa pelo host do
iframe.)

E o avesso disso, medido em **28/10/2026** e que custou a mesma tarde: **ao reabrir a conversa, o
`structuredContent` não vem.** O host remonta o iframe e reencaminha o resultado da chamada antiga,
mas o que ele guardou foi o texto. A view caía no caminho de erro, que imprime o texto cru — e o
sintoma era o gráfico da dash de status *virando JSON na tela*, que parece defeito de desenho e não
é. O conserto é `estruturado()` recuperar o objeto do texto quando o estruturado falta
(`apps/comum/resultado.ts`), e isso é legítimo **porque** o texto deste caminho é o estruturado
serializado: desfaz um `JSON.stringify` do host, não interpreta prosa. `isError`, prosa, array,
escalar e texto truncado seguem voltando `undefined`, para falha continuar aparecendo como falha. A
regra da view não mudou — ela nunca monta tela a partir de texto; quem recupera é a ponte, uma vez.
`tests/ponte-de-app.test.ts` é a guarda, e a parte pura mora fora da `ponte.ts` só porque a ponte
toca DOM e DOM existe apenas no `apps/tsconfig.json`.

E o que **não** se conserta daqui: se o host não remontar o iframe, não há jeito. O
`_meta.ui.resourceUri` mora na definição da ferramenta e é resolvido ao vivo, o `ext-apps` 2.0.3 não
tem lado de resultado para ele, e o protocolo não tem nenhum método de estado persistido. Para saber
em qual dos dois casos se está, reabrir uma conversa que tenha o **andaime**: tabela na tela = iframe
remontado, e o conserto vale; JSON cru = iframe que não nasceu, e isso é bug de host.

A segunda morde na hora de construir: o `vite-plugin-singlefile` só desliga o code
splitting quando o build tem **uma** entrada. Com as views dividindo `apps/comum/`, um build
multi-entrada deixaria o chunk compartilhado fora do HTML — e isso não falha no build, falha como app
que não renderiza na máquina de outra pessoa. Daí `scripts/construir-apps.mjs` rodar **um build por
view**, e a guarda ler o HTML construído. O fonte das dashes mora em `apps/`, fora de `src/`, porque é
o único código do repo que roda no navegador e não no processo do servidor.

**4. As datas usam meio-dia local.** `toMs` combina a data com 12:00 **local** para o fuso não
deslocar o dia exibido no ClickUp. Consequência: os testes **só passam com `TZ=America/Sao_Paulo`**,
pinado em `vitest.config.ts` e no CI. Em `TZ=UTC` a paridade inteira reprova com sintoma de bug de
cálculo. `tests/fuso.test.ts` existe para que a falha diga a verdade.

## Idioma

**Prosa em pt-BR. Identificador em pt-BR, exceto quando o nome vem de fora.** "De fora" é uma lista
curta e verificável: função **portada** do `cucli` guarda o nome do original, porque é isso que deixa
a paridade rastreável até o Python (`buildPlan` ← `build_plan`, `toMs` ← `_to_ms`, `render`);
**campo de contrato** — do MCP ou da API do ClickUp — guarda o nome do campo (`planHash` é o
`plan_hash` que `aplicar` exige; `space_id` não vira `id_do_espaco`); e **idioma de biblioteca**
fica como a biblioteca o escreve (`logger`, do `pino`). Fora disso, pt-BR: `lerSelos`,
`montarPlano`, `conferirSelos`, `resolverVariaveis`.

A pergunta que decide é uma: *este nome vem de fora?* A regra foi revista em **27/10/2026** depois de
medida — 251 dos 256 identificadores exportados de `src/` eram pt-BR, e os cinco restantes vinham
todos de fora. A versão anterior pedia inglês, o que custaria renomear 251 nomes e apagar a
rastreabilidade de `buildPlan` e `toMs` no caminho. A medição e o histórico estão em
[`docs/idioma.md`](docs/idioma.md); a guarda `check:idioma` cobre a **prosa**, e o identificador
continua sendo revisão.

A exceção herdada do `slack-bot` e que aqui vale dobrado: **nome e descrição de ferramenta MCP são
prosa**, porque é o que o modelo lê para decidir — e são lidos por modelos que não são o Claude (o
produto roda em Claude Code, Claude Desktop, Cursor, VS Code…). `aplicarPlano()` em TS,
`aplicar_template` como ferramenta. Descrição vaga em `aplicar` custa escrita errada num host que
não tem o nosso contexto.

## As fronteiras que têm guarda (e por quê)

| Regra | Guarda | Por que existe |
|---|---|---|
| Nada em `src/` escreve em `stdout` | `check:stdout` + teste dinâmico | Armadilha 1 |
| `src/core/` não conhece o protocolo | `check:core` | É o que garante que ferramenta e app chamem a **mesma** função, em vez de duas que divergem |
| `src/core/` não lê ambiente — nem `process.env`, nem importando `lib/config.ts` | `check:core` (duas regras) | O que o núcleo precisa do mundo chega como `Ambiente`, resolvido em `resolverAmbiente()`. **As duas regras são uma só defesa**: sem proibir o import, o núcleo volta a depender de env pela porta dos fundos — que é como `destino.ts` e `manutencao.ts` dependiam, sem citá-la |
| Não há `DELETE` nas tabelas de registro | Gatilhos no `schema.sql` | Registro reescrito por acidente é procedência perdida. Exceção **única e declarada**: retenção de `chamadas` |
| Alteração de schema com prefixo de **data** | `check:migracoes` | `NNN_` colide quando duas pessoas abrem PR na mesma semana |
| Segredo nunca em arquivo rastreado | `check:segredo` | Procura a **forma** `pk_<dígitos>_<alfanum>`, não a substring `pk_` — senão reprovaria a própria documentação |
| Golden file nunca reformatado | `.prettierignore` + `tests/golden.test.ts` | Reformatar é apagar a especificação. Aconteceu em 23/10/2026 |
| Cópia de outro repo tem procedência | `check:copias` | Casa a tabela de `docs/copias.md` com o cabeçalho `origem: … @ data` nas DUAS direções: lista errada é pior que lista nenhuma |
| Dependência nova tem justificativa | `check:dependencias` + `--frozen-lockfile` | O lockfile já tinha guarda; a linha em `docs/dependencias.md` com motivo e alternativa descartada não tinha |
| Nenhum id de space do ClickUp escrito em `src/` | `tests/status.test.ts` | O mapa selo → space é **dado de equipe** e mora no `selos.yaml`, em git (4b.1). Id em código é a dash de status que não vê o selo novo até alguém editar TypeScript — e a guarda pegou o primeiro caso sozinha: um id de verdade num exemplo de comentário |
| HTML de app sem **nenhuma** origem externa | `tests/apps.test.ts`, lendo o HTML **construído** | Armadilha 3. Quem introduz origem externa num app quase nunca escreve a URL à mão: ela entra pelo `vite`, como chunk que não foi inlinado. Olhar o fonte aprovaria exatamente esses casos |
| Banco de teste abre com os pragmas de **produção** (menos `synchronous`) | `tests/schema.test.ts` | Faltava `journal_mode = WAL`, então a suíte rodava em journal de rollback com fsync por transação: um plano de 125 nós custava ~2 s de disco e estourava o teto de 5 s do vitest **sob a paralelização do CI**. O sintoma era "timeout" em teste que não falava de disco — e em teste diferente a cada rodada. `synchronous` é a única troca permitida: compra durabilidade contra queda de energia, que é o que nenhum teste afirma |
| Prosa em pt-BR | `check:idioma` | Conta palavra funcional inglesa por bloco de comentário. **Não** julga identificador — a regra dele é "vem de fora?", e é revisão: ver `docs/idioma.md` |

## O harness de `.claude/`, e o que ele recusa

As guardas do CI dizem "você quebrou isto" dez minutos depois, num PR, com a cabeça já em outro
assunto. O harness fecha o laço: recusa no momento da escrita, com a frase que explica o porquê.
**Ele não substitui o CI** — o CI é o que decide se mergeia, e é ele que vale para quem não usa este
repo pelo Claude Code. São duas redes, e a de baixo continua sendo o CI.

| O que é recusado | Onde | Por quê |
|---|---|---|
| `console.log`/`stdout` em `src/`, protocolo em `src/core/`, `pino()` sem `destination(2)` | `antes-de-escrever.mjs` | Armadilhas 1 e 2 do `check:core` |
| Editar `tests/golden/` | hook + `deny` de permissão | Reformatar é apagar a especificação |
| Token com forma `pk_…`, em qualquer caminho | `antes-de-escrever.mjs` | §2.3 |
| `TZ` fora de `America/Sao_Paulo`, linha de selo < 3 caracteres, `NNN_` em `schema/alteracoes/` | `antes-de-escrever.mjs` | Armadilhas 4 e 2; §6 |
| `git push`, `gh pr merge`, `--no-verify`, `DELETE` em tabela de registro | `antes-de-rodar.mjs` + `deny` | `push` é do humano (B1); guarda desligada é guarda que não existe |
| Assunto de commit fora de `escopo: frase` | `antes-de-rodar.mjs` | É o formato que o `git log` deste repo tem |

E o que ele **faz**, sem recusar: roda a guarda pertinente ao caminho depois de cada escrita
(`depois-de-escrever.mjs`), injeta as quatro armadilhas e o estado da grade no começo da sessão, e
roda o portão do CI em segundo plano ao fim do turno, acordando o modelo se reprovar.

As regras **não são do harness**: moram em `scripts/regras-de-guarda.mjs`, de onde os `check-*.mjs`
também as leem. Produto não depende de ferramenta de quem edita — por isso o módulo está em
`scripts/` e não em `.claude/`. E `tests/harness.test.ts` planta uma violação por regra: guarda que
não reprova é pior que guarda nenhuma, porque dá a sensação de estar protegido.

## O que parece dívida e é decisão

Cinco coisas que uma análise crítica levanta e que **não** se conserta. Estão aqui para ninguém
"arrumar" na próxima passada — era o §8 de um `DIVIDA-TECNICA.md` que nunca existiu neste repo, retirado quando o que
nele era trabalho virou issue. Isto não era trabalho: é guarda contra trabalho indesejado.

- **Os quatro deltas, em vez de um `atribuir_selo` genérico.** Um modelo que recebe o objeto inteiro
  reenvia o que ele *acha* que havia, e a linha que ele não conhecia some sem erro nenhum. As quatro
  funções são pequenas e chatas de propósito (`src/core/selos/deltas.ts`, cabeçalho).
- **O texto como contrato, com `comoTexto` por ferramenta.** Parece duplicação de formatação, mas o
  app é enfeite e o texto é o contrato (§3.4): nem todo host renderiza app.
- **A projeção `core → snake_case` em cada `tools/*.ts`.** São dois contratos diferentes — o interno
  e o que vai no `outputSchema` — e colapsá-los faria renomear campo interno virar quebra de API de
  ferramenta. (E o `outputSchema` é levado a sério: `z.object` vira `additionalProperties: false`,
  então campo que o código põe e o schema não declara faz o host **descartar a resposta inteira**.
  `tests/contrato-de-saida.test.ts` é a guarda disso, e nasceu de um defeito real.)
- **Os `...(x === undefined ? {} : { x })`.** São consequência de `exactOptionalPropertyTypes`, que é
  escolha de `tsconfig`. Se um dia incomodarem o suficiente, o que se discute é o flag, não as ~40
  ocorrências.
- **O casamento de linha do selo por "contém"** — já é a armadilha 2 acima, e é o caso em que mexer
  parece mais tentador.

## O que NÃO existe aqui, de propósito

Servidor HTTP, porta de rede, login, sessão, papéis, cofre de token cifrado, e qualquer ferramenta
que receba ou devolva o token. Se a resposta para um problema parecer "subir um HTTP em localhost",
a resposta está errada: é voltar ao desenho v2 (só no histórico do git), que a premissa de MCP
local descartou — o §0 do `PROJETO.md` lista o que ela removeu.

Também não existe: ferramenta que **apague** algo no ClickUp, em nenhuma versão deste escopo.

## Onde o cadastro mora

`selos/selos.yaml` e `templates/*.yaml`, **em git, neste repo** (decisão B1 de 23/10/2026). O SQLite
guarda só o que é local e mutável: cache de membros, registro de execução, balde e trava. Consequência
operacional: a grade só é a mesma para todos **depois do `git pull`**, então os deltas commitam
(mensagem gerada, do tipo `selo(logos): + Kevin em Design`) e `conferir_selos` avisa quando o arquivo
está sujo ou atrás do remoto. **`push` é do humano, não da ferramenta.**

Por isso o `master` **não** trava push direto (B1c): o CI é obrigatório para mergear PR e roda também
em `push` no `master`, mas um delta de selo não precisa de PR para valer.
