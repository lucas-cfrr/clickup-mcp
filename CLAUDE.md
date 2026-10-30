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

E uma regra de view que custa barato escrever e caro descobrir: **view é por forma de saída, não por
assunto.** A `plano` lê o `SAIDA_PLANEJAR` de um template; a `avulso` (4c.9) lê o
`SAIDA_PLANEJAR_AVULSO`, que não tem template, variáveis nem statuses. Pendurar a mesma view nas duas
não falha no build — falha como tela montada a partir de campo que não existe. Quando a saída difere,
a view é nova, e o que se compartilha é `apps/comum/` e as classes do `tokens.css`.

E a consequência disso no servidor: **view que confirma precisa que a saída seja autossuficiente.** O
botão da `avulso` cria chamando a MESMA ferramenta com os mesmos argumentos mais o `plan_hash` — então
a resposta ecoa o `pedido` **já resolvido** (datas em `AAAA-MM-DD`, pessoas pelo `username`). Ecoar a
expressão (`'em 10 dias'`) faria a dash reresolvê-la ao confirmar, e uma dash aberta às 23h59 e
confirmada às 00h01 criaria um plano diferente do revisado. `tests/avulso-tool.test.ts` prova que
reenviar o eco dá o mesmo hash — sem isso, o botão recusaria a si mesmo.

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

E o corolário que custou um uso real, em 29/10/2026: **o texto da resposta também é instrução para o
modelo.** O `comoTexto` do `planejar_avulso` dizia "Para CRIAR, repita esta chamada com
`confirmar: true`" — e o modelo repetiu, criou sem ninguém ver, e a dash apareceu duas vezes na
conversa (a segunda já com a tarefa criada). A confirmação é da pessoa, pelo botão. Hoje o texto diz
`NÃO repita esta chamada por conta própria`, e **há teste afirmando isso**: frase que decide
comportamento do produto não tem tipo nem compilador, então a guarda é um teste
(`tests/avulso-tool.test.ts`).

E o limite, para ninguém procurar o conserto no lugar errado: **o servidor não distingue uma chamada
do botão de uma chamada do modelo.** O host repassa o `tools/call` do iframe como um `tools/call`
comum, o protocolo não carrega marca de origem, e um segredo por plano não resolveria — o modelo lê o
mesmo `structuredContent` que a dash lê. Daí a garantia ser prosa mais teste. E daí `confirmar: true`
**não** ser proibido: num host sem app (o Claude Code) ele é o único caminho, e ali a descrição manda
perguntar antes.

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
| `list:<id>` na allowlist de escrita é **literal**: `space:X` liberado não autoriza `list:Y` dentro de `X` | `tests/destino-lista.test.ts` | Saber se `Y` está dentro de `X` custaria requisição à API e abriria uma porta de escrita que quem configurou a env não escreveu. A frase da recusa diz o que está liberado, porque o conserto é a env |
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
| `git push` em `master`/`main`, `gh pr merge`, `--no-verify`, `DELETE` em tabela de registro | `antes-de-rodar.mjs` + `deny` | Publicar no ramo principal é do humano (B1); guarda desligada é guarda que não existe. Push em **ramo de trabalho** passa desde 30/10/2026 — a regra valia para todo push, e o efeito era trabalho de branch (inclusive abrir PR) terminando sempre em duas linhas copiadas à mão. A regra pura é `pushEmRamoProtegido`, e ela cobre o que não nomeia o ramo: `HEAD:master`, `:main`, `--all`, `--mirror` |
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
- **As três ferramentas que escrevem pedem a MESMA coisa duas vezes.** `aplicar`,
  `planejar_avulso` e `cobrar` exigem `confirmar` **e** `plan_hash`, e isso parece cerimônia dobrada
  num pedido de três tarefas — era, de fato, o "atalho de uma chamada" que a issue #17 desenhou e
  que foi desfeito em 29/10/2026. O que decide é quem monta os argumentos: num host é o **modelo**, e
  `confirmar: true` na primeira chamada é criação que ninguém viu. "Escolha declarada de quem chamou"
  só é declarada se houver alguém para declarar. O hash é o que amarra o que foi lido ao que vai ser
  criado (§4.2); o `confirmar` obrigatório é o que impede a intenção de ser omitida. Na `cobrar`
  (fase 4d) a mesma cerimônia é a mais fácil de defender: o que sai dela é notificação para outras
  pessoas, e **não existe `descobrar`** — comentário publicado não volta.
- **O texto como contrato, com `comoTexto` por ferramenta.** Parece duplicação de formatação, mas o
  app é enfeite e o texto é o contrato (§3.4): nem todo host renderiza app.
- **A projeção `core → snake_case` em cada `tools/*.ts`.** São dois contratos diferentes — o interno
  e o que vai no `outputSchema` — e colapsá-los faria renomear campo interno virar quebra de API de
  ferramenta. (E o `outputSchema` é levado a sério: `z.object` vira `additionalProperties: false`,
  então campo que o código põe e o schema não declara faz o host **descartar a resposta inteira**.
  `tests/contrato-de-saida.test.ts` é a guarda disso, e nasceu de um defeito real.)
- **As duas semânticas de vencimento convivendo em `corpoDaTarefa`.** `due_in_days`/`due_in_months`/
  `start_in_days` contam do **`start` do plano**; `vence_em`/`vence_em_dias` (fase 4c) contam da
  **tarefa mãe**. Parece inconsistência a unificar, e unificar é escolher uma das duas: a de template
  é a do Python e tem **21 golden files** atrás, e a do avulso existe porque num pedido pontual não há
  "mês do plano" — há datas próprias. O que o arquivo faz em vez de unificar é **recusar a mistura na
  mesma tarefa**, porque a diferença entre "3 dias depois do início do mês" e "3 dias depois da mãe" é
  invisível na resposta e visível só no ClickUp, uma semana depois. E a derivação de baixo para cima
  (mãe sem vencimento vence com a última filha) só age onde alguma descendente usa as chaves do
  avulso — a condição é estrutural de propósito: sem ela, o `Desenvolvimento` do `sprint` passou a
  vencer um dia antes, e a paridade reprovou com cara de bug de fuso.
- **Os `...(x === undefined ? {} : { x })`.** São consequência de `exactOptionalPropertyTypes`, que é
  escolha de `tsconfig`. Se um dia incomodarem o suficiente, o que se discute é o flag, não as ~40
  ocorrências.
- **O casamento de linha do selo por "contém"** — já é a armadilha 2 acima, e é o caso em que mexer
  parece mais tentador.

## Alteração de schema alcança banco que já existe (e isso não é automático)

O `schema.sql` é todo `CREATE TABLE IF NOT EXISTS`, então **coluna nova no `CREATE` nunca chega a um
banco que já nasceu**: o `IF NOT EXISTS` acha a tabela, não faz nada, e o código passa a consultar
coluna que não está lá. O sintoma é `no such column` só para quem já usava o produto, e em nenhuma
máquina nova — o pior tipo de falha. Por isso toda alteração é **um arquivo em
`schema/alteracoes/AAAA-MM-DD-descricao.sql`** (o prefixo de data é `check:migracoes`) **e** o
`aplicarAlteracoes(db)` de `src/lib/db.ts`, que roda na abertura, em ordem lexicográfica — que é
cronológica —, com a tabela de controle `alteracoes_aplicadas`.

Três coisas dele que não se mexem sem pensar.

**Banco novo MARCA sem executar.** `abrirBanco` pergunta — **antes** do `aplicarSchema`, que é quem
cria as tabelas — se `execucoes` existe; se não existia, o arquivo nasceu agora, o `schema.sql` já
trouxe o estado final, e as alterações são registradas sem rodar. Isso não é otimização: é o que
permite o aplicador **não tolerar erro nenhum**. A versão anterior rodava tudo e capturava
`duplicate column name` — e como o `db.exec` aborta no primeiro statement que falha, o
`DROP`/`CREATE TRIGGER` que vinha depois do `ALTER TABLE` no mesmo arquivo **não rodava**, com a
linha gravada como aplicada. Meia migração marcada como inteira é um banco que ninguém conserta
depois, e era o que o próprio comentário prometia evitar.

**Gatilho que muda vai com `DROP TRIGGER` antes do `CREATE`**, porque `CREATE TRIGGER IF NOT EXISTS`
não substitui o que já existe. Foi o que a coluna `espec` precisou, para que o
`execucoes_update_restrito` passasse a protegê-la também — sem isso, num banco antigo, a única coluna
de procedência reescrevível seria justamente a nova.

**A tabela de controle mora no `schema.sql`, não num `CREATE TABLE` inline.** Schema com duas fontes
diverge; e ela precisa do gatilho de `DELETE` que as outras tabelas de registro têm, porque apagar
uma linha dali faz a alteração rodar de novo e o `ALTER TABLE` da segunda vez falhar. É por isso que
`chamadas` continua sendo a **única** tabela sem `_sem_delete`, como o `schema.sql` afirma.

A primeira alteração do repo é a `2026-10-29-execucoes-espec.sql`, e `tests/schema.test.ts` monta o
banco antigo **desfazendo** a 4c sobre o schema de verdade — derruba a coluna e o gatilho — em vez de
escrever um `CREATE TABLE` reduzido à mão: um banco de mentira passaria mesmo se o `schema.sql` e a
alteração discordassem, que é justamente o que pode dar errado aqui.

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
