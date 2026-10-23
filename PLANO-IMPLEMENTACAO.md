# Plano de implementação — `clickup-mcp` v3

23/10/2026 · deriva do [`ESCOPO-V3.md`](docs/ESCOPO-V3.md) e **não o re-decide**. Onde este plano
discorda ou acrescenta, está marcado com **▲** e tem o motivo escrito — são cinco pontos, todos
achados de inspeção do código real (`clickup-cli`) e do estado do diretório, não opinião.

**Revisado em 23/10/2026:** o **B1 foi decidido por inteiro** — repo privado
`lucas-cfrr/clickup-mcp`, **repo único**, e o `master` com **checks obrigatórios no PR sem travar
push direto** (B1c). A tarefa 0.1 está **feita**; §1 e §3 registram o que as escolhas implicam.
Dos três bloqueios originais restam **B2** (token) e **B3** (o teste de dez minutos).

O escopo descreve **o que** o produto é. Este documento é **em que ordem**, **com qual critério de
pronto por tarefa**, e **o que bloqueia o quê**. A numeração das fases é a do §13 do escopo.

---

## 0. Estado de partida, conferido

| Fato | Consequência no plano |
|---|---|
| ~~`/home/lucas/clickup_mcp` não é repositório git~~ → **feito em 23/10/2026**: `git init -b master`, `.gitignore`, um commit com os escopos e o plano, e `origin` em **`github.com/lucas-cfrr/clickup-mcp` (privado)** | Era pré-condição da fase 1, não burocracia: os deltas do selo **commitam** (§4.4). Tarefa 0.1 fechada |
| `clickup-cli` está em `/home/lucas/clickup-cli`, com `.venv` funcionando — `python -m cucli list create sprint --var numero=12 --start 2026-11-01 --dry-run` **roda hoje** e imprime o plano em YAML | Os golden files da fase 2 são geráveis **agora**, antes de escrever TypeScript. Isso vira tarefa 0.7, não tarefa da fase 2 |
| O núcleo a portar são **4 arquivos / ~310 linhas úteis**: `placeholders.py` (36), `assignments.py` (118), `templates.py` (307, dos quais `apply_plan` e abaixo é fase 3), `client.py` (149) | O porte é pequeno e bem delimitado. O risco não está no volume, está na **paridade exata de datas e de casamento de nome** |
| Os 5 templates usam as variáveis `{{selo}}`, `{{numero}}`, `{{start}}`, `{{mes}}`, `{{ano}}`, `{{mes_nome}}`, `{{aa}}`, `{{dia}}`, `{{n}}`. **Nenhum usa `{{today}}`** | O golden é determinístico com `--start` fixo, sem precisar congelar o relógio para gerar. (O relógio falso continua necessário no teste do balde.) |
| 4 dos 5 templates têm `assign_by_team` com `key_column: Tarefas` e `team: "{{selo}}"`; `sprint` não tem nenhum | A compatibilidade de `assign_by_team` (§5.2) é usada por 4 de 5 templates — não é caminho de exceção, é o caminho normal da fase 2 |
| `equipes.csv`: 6 linhas × 5 selos (`RealPolitik, Logos, Timeless, Psicologia, Teste`). **O escopo diz 7 linhas; são 6** (`Copy, Web, Design, Edicao, Postagem, Roteiro`) | Correção de fato, sem consequência de desenho. Onde o escopo diz "7 linhas × 5 selos" (§4, §10.1), leia 6 |
| As células têm **nome parcial**: `Kevin`, `Emily`, `Isidoro`, `Caue`, `Miguel Morae`, `Artur Bruno` | A importação da fase 1 é o **primeiro teste de verdade** do §4.2, e vai produzir ambiguidade. Tarefa 1.5 trata disso explicitamente |
| O fuso da máquina é **-03**; `_to_ms` usa **meio-dia local** (`due_date: 1793631600000` = 02/11/2026 12:00 -03) | Os testes de paridade **pinam `TZ=America/Sao_Paulo`**. Sem isso o golden falha em CI com `TZ=UTC` e o sintoma parece bug de data |

---

## 1. O que bloqueia, e precisa de decisão antes do código

Eram três itens. O **B1 está decidido por inteiro**, nas três sub-decisões abaixo. Restam **B2**,
que bloqueia a fase 1, e **B3**, que bloqueia só a fase 4.

### B1 — Onde o repo mora, e se o cadastro mora com ele (§14, questão 1) · **DECIDIDO em 23/10/2026**

Era o bloqueio da fase 1, porque os deltas de selo commitam (§4.4) e `conferir_selos` avisa quando o
`selos.yaml` está **atrás do remoto** (§4.1) — as duas coisas exigem um remoto decidido.

| Sub-decisão | Escolha | O que ela implica |
|---|---|---|
| **B1a — dono e visibilidade** | **`lucas-cfrr/clickup-mcp`, privado**, default `master` — a mesma conta do `clickup-cli` (o `barca-db` é que fica na org `LOGOS-Editora`) | O cadastro do selo é **dado de equipe** (§4.1) num repo **pessoal**: compartilhar com as outras quatro pessoas exige **convite por colaborador**, um a um, com escrita. É o item de operação que esta escolha cria, e está em §10 como risco |
| **B1b — onde o cadastro mora** | **Repo único.** `selos/` e `templates/` ficam **dentro** do `clickup-mcp`, como o §2 do escopo já desenhava | **`CLICKUP_DADOS_DIR` deixa de existir** — era a consequência da opção descartada. `lerSelo(slug)` lê de `selos/` relativo à raiz do pacote, e `templates/` idem. Simplifica a fase 1: nada de segundo clone, nada de caminho configurável |
| **B1c — a proteção do `master`** | **Checks obrigatórios para mergear PR; `master` aceita push direto** | Os deltas de selo (§4.4) commitam e a pessoa dá `push` sem atrito. A trava contra push direto de **código** se perde, e a compensação entra na tarefa 0.6: **o CI roda em `push` no `master`, não só em `pull_request`**. Detalhe de ordem abaixo |

### B1c — A proteção do `master` · **DECIDIDO em 23/10/2026, pela recomendação**

Com `selos/` neste repo, as duas regras do escopo colidiam: o §9.3 pede **branch protection no
`master`** com `typecheck`/`lint`/`test`/`check:*` obrigatórios para mergear, e o §4.4 diz que cada
delta de selo termina em **um commit** no `master`, com o `push` sendo do humano. Protegido o
`master` contra push direto, `atribuir_pessoa` commita e o `git push` da pessoa **é recusado** — com
o sintoma aparecendo longe da causa, na hora de compartilhar a grade.

**Decisão: checks obrigatórios para mergear PR, e `master` aceitando push direto.** O motivo é o
propósito do §4.1: a grade só é a mesma para todos **depois do `git pull`**, e rotear cada edição de
célula por PR devolve exatamente o atrito que YAML+git existia para evitar. O que se perde vale dito
em voz alta: **num repo pessoal com um único admin, branch protection é conselho, não trava** — a
guarda que vale é o CI ser obrigatório, e é ela que a fase 0 entrega.

Três consequências, todas pequenas e todas já alocadas:

1. **O CI roda em `push` no `master` também**, não só em `pull_request` (tarefa 0.6). Um delta de
   selo não quebra `typecheck`, mas um push direto de código quebraria em silêncio — e o ponto de
   abrir mão da trava é não ficar sem o aviso.
2. **O ruleset é configurado dentro da 0.6, não agora.** Checks obrigatórios se declaram por
   **nome de job**, e os jobs só existem quando o workflow existir. Configurar antes criaria um
   ruleset apontando para job inexistente, que é o jeito clássico de um PR ficar travado para
   sempre esperando um check que ninguém vai rodar.
3. **A tarefa 1.7 encurta**: `conferir_selos` avisa sobre o `master`, como o §4.1 escreveu. A
   alternativa descartada (deltas numa branch `selos/*` que alguém mergeia) exigiria que o aviso
   falasse de **branch** em vez de `master` — é o trabalho a mais que essa decisão evita.

### B2 — O token, e quem tem escrita nos spaces (§14, questões 3 e 4) · **bloqueia a fase 1 parcialmente**

A fase 1 precisa de `GET /team` real para resolver os nomes do CSV. Então antes dela: um token
válido em `~/.config/clickup-mcp/token`, e a confirmação de que o space de testes `90177957205`
responde. Não é decisão de desenho, é pré-condição de execução — mas se faltar, a fase 1 para no
meio e só o esqueleto fica pronto.

### B3 — O teste de dez minutos do §3.5 · **bloqueia a fase 4, e só ela**

É tarefa 0.8, e de propósito vem na fase 0: informa uma fase inteira e custa dez minutos. O
resultado vai **escrito no `README`** (critério de pronto da fase 0), com a versão do Claude Desktop
e do app de exemplo. Se não renderizar, a fase 4 fica em espera e **nada mais muda** — o que é
exatamente o seguro que o §3.4 compra.

---

## 2. Os cinco **▲** — onde este plano acrescenta ao escopo

### ▲1 — A paridade do plano não pode ser comparação literal de responsável

É o ponto mais importante deste documento, e o escopo não o resolve.

O `--dry-run` do `cucli` emite, por tarefa, `assignee_names: [Gabriela Leal, Gabriel Ribeiro]` — as
**strings do CSV**. O v3 resolve no cadastro e guarda `{id, nome}`, onde `nome` é o `username` do
ClickUp (`Gabriela de Moraes Leal`). Então o plano em TS **não pode** produzir a mesma string, e o
critério "plano idêntico ao `--dry-run`" (§13, fase 2) é inalcançável como está escrito.

**Proposta, em duas partes:**

1. **O `selos.yaml` guarda três campos por pessoa, não dois:**
   ```yaml
   Design: [{id: 234567, nome: Gabriela de Moraes Leal, rotulo: Gabriela Leal}]
   ```
   `id` é autoridade (§4.2), `nome` é o rótulo de hoje (e o que `conferir_selos` compara), e
   `rotulo` é **o que estava escrito no cadastro de origem** — preenchido pela importação do CSV, e
   pelo nome digitado quando alguém usa `atribuir_pessoa` por nome. Custa um campo e paga três
   coisas: a paridade abaixo, a mensagem de erro ("o `rotulo` 'Kevin' resolveu para Kevin Souza") e
   o diff legível quando um `username` muda no ClickUp.
2. **O teste de paridade compara em dois níveis:** o plano inteiro **sem** responsáveis (estrutura,
   ordem, `due_date`/`start_date` em ms, `checklists`, `subtasks`, `custom_fields`, `statuses`) tem
   de ser byte-idêntico ao golden; e os responsáveis são comparados pela projeção
   `id → rotulo`, que **tem** de dar exatamente o `assignee_names` do golden, na mesma ordem.

Sem isso, o teste que o escopo chama de "o teste que decide o porte" não é escrevível.

### ▲2 — `TZ` pinado nos testes, e o `start` vindo do host

`_to_ms` é meio-dia **local**. Em CI com `TZ=UTC`, `due_date` sai 3 h diferente e a suíte inteira de
paridade reprova com sintoma de bug de cálculo. Então: `TZ=America/Sao_Paulo` no `vitest.config.ts`
e no workflow de CI, **e um teste que afirma isso** (um caso que falharia em UTC), porque variável
de ambiente silenciosamente ausente é o jeito clássico de essa guarda morrer.

### ▲3 — Os golden files são tarefa da fase 0, não da fase 2

Gerá-los depende do `cucli` rodando com o `.venv` atual e com o `equipes.csv` atual. Qualquer
mexida no repo Python depois disso (e o §14 questão 7 prevê mexida: o corte da escrita) muda a
referência. Então: gerar **agora**, commitar em `tests/golden/` com um `README` dizendo o comando
exato, a data e o commit do `clickup-cli` que os produziu. É o que torna o golden uma especificação
em vez de um retrato de um estado que ninguém mais reproduz.

### ▲4 — Uma fase 2.5 curta: o cliente ClickUp **antes** do `aplicar`

O §13 põe cliente HTTP, balde, `planejar` com custo, `aplicar` assíncrono, fila,
`status_execucao`, `retomar_execucao`, `plan_hash`, allowlist, `node_id` e `manutencao` **todos na
fase 3**. É a fase mais pesada do escopo por uma margem grande, e metade dela (cliente, retry, 429,
paginação, balde persistido) é testável **sem escrever nada no ClickUp**.

**Proposta: partir em 3a e 3b.** `3a` = cliente + balde + `arvore`/`membros` reais + `planejar` com
custo e estimativa (tudo leitura, tudo verificável com cliente falso e relógio falso). `3b` =
`aplicar`, fila, registro, retomada, `plan_hash`, allowlist. O critério de pronto da `3a` é o
orçamento de requisições de §12 batendo nos 5 templates; o da `3b` é o teste de matar o processo no
meio de um `posts-instagram`. São dois critérios independentes, e hoje estão amarrados num só.

### ▲5 — `conferir_selos` precisa do git, e o git precisa de um teste chato

"Avisa quando o `selos.yaml` está sujo ou atrás do remoto" (§4.1) implica `git status` e
`git rev-list --count @{u}..` a partir do processo. Duas coisas que o escopo não diz e que mordem:
**não pode haver `git fetch` no caminho de leitura** (rede silenciosa, lenta, e pode pedir
credencial em `stdin` — num servidor stdio isso **travaria o processo**), então o aviso é "atrás do
remoto **na última vez que você buscou**", com a data; e a camada git vai atrás de uma interface
(`GitSelos`) para que a suíte use um repositório temporário de verdade, não mock.

---

## 3. Fase 0 — Fundação local

Entrega: um servidor stdio que acopla em três hosts e responde `meu_acesso`. Nada de ClickUp ainda.

| # | Tarefa | Pronto quando |
|---|---|---|
| 0.1 | ~~`git init`, `.gitignore`, `master`, remoto de B1~~ · **FEITA em 23/10/2026**: repo privado `lucas-cfrr/clickup-mcp`, `master` rastreando `origin`, `.gitignore` com `node_modules/`, `dist/`, `.env*` e `*.db{,-wal,-shm}`. **Resta** mover os escopos e o plano para `docs/` | ~~`git log` tem um commit e o remoto responde~~ ✔ · `docs/` tem os quatro documentos |
| 0.2 | `package.json` único: Node `>=22.22.0`, pnpm `11.7.0`, TS `^7.0.2`, `vitest ^4.1.11`, `oxlint`, `biome`, `zod ~4.3.6`, `pino ^10.3.1`, `yaml`. **`pnpm add @modelcontextprotocol/server @modelcontextprotocol/core @modelcontextprotocol/ext-apps` e conferir o par de versões no lockfile** (§9.2 avisa que o parágrafo não é autoridade) | `pnpm install --frozen-lockfile` passa; `docs/dependencias.md` tem uma linha por dependência |
| 0.3 | Esqueleto de `src/{core,mcp,apps,lib}` conforme §2, com um arquivo por módulo e `TODO` tipado | `pnpm typecheck` passa num repo vazio de lógica |
| 0.4 | `src/lib/logger.ts` (**pino em `stderr`**), `config.ts` (precedência de token de §2.3, recusa de modo frouxo), `fingerprint.ts` (`pk_…` + 12 hex de sha256), `db.ts` (`node:sqlite`, pragmas `WAL`/`foreign_keys`/`busy_timeout`/`synchronous=FULL`, `BEGIN IMMEDIATE`) | Teste: arquivo de token `644` **recusa no boot** com frase em pt-BR; `fingerprint` nunca devolve o valor |
| 0.5 | `schema/schema.sql`: `execucoes`, `execucao_itens`, `chamadas`, `clickup_members`, `balde` — `STRICT`, `CHECK ... GLOB` nas datas, booleano com `CHECK (x IN (0,1))`, gatilhos `sem_update`/`sem_delete` e a exceção de retenção **declarada com o motivo**. Aplicado no boot | Teste contra o schema real em arquivo temporário: `UPDATE` e `DELETE` nas três tabelas de registro **falham**; `INTEGER` não aceita `'banana'` |
| 0.6 | As guardas de §9.3 em `scripts/`: `check-sem-stdout.mjs`, `check-core-puro.mjs`, `check-migration-numbering.mjs`, `check-sem-segredo.mjs`. Workflow com `typecheck`, `lint`, `test`, `check:*`, `--frozen-lockfile`, disparando em **`pull_request` e `push` no `master`** (B1c, consequência 1). **Depois** disso, o ruleset: checks obrigatórios para mergear, **sem** travar push direto (B1c, consequência 2 — o ruleset vem por último porque nomeia os jobs) | Um `console.log` plantado em `src/core/` **reprova**; `pk_live_exemplo` plantado num arquivo versionado **reprova**; um PR com `test` vermelho **não mergeia**; `git push origin master` com um delta de selo **passa** |
| 0.7 | **▲3** Gerar os golden files: 5 templates × 5 selos × `--start 2026-11-01`, pelo `--dry-run` do `cucli`, em `tests/golden/`, com `tests/golden/README.md` (comando, data, commit do `clickup-cli`) | 25 arquivos commitados; o `README` permite regerá-los idênticos |
| 0.8 | **B3** O teste de dez minutos do §3.5: app de exemplo em stdio no Claude Desktop | O resultado está **escrito no `README`** com as versões |
| 0.9 | `src/mcp/server.ts` stdio + `meu_acesso`; **capacidade `io.modelcontextprotocol/ui` declarada já aqui** (§3.2 — é a causa-raiz conhecida de app invisível, e declarar antes de ter app não custa nada); trechos de config de §9.4 no `README` (Desktop, Claude Code, Cursor, VS Code) | Acopla nos **três** hosts e `meu_acesso` responde impressão digital nos três |
| 0.10 | `CLAUDE.md` do repo: quando ler, o que não se deduz do código, e as três armadilhas (`stdout`, CSP das apps, casamento por "contém") | Existe e tem as três armadilhas nomeadas |

**O teste de `stdout` de §12 entra aqui, não depois:** processo filho, uma ferramenta chamada,
falha se `stdout` receber byte que não seja JSON-RPC — **inclusive com `pino-pretty` ligado por
engano**, que é o caso que de fato acontece.

---

## 4. Fase 1 — Selo

Entrega: a grade dos 5 selos em YAML versionado, editável por delta, com a deriva conferível.
Depende só de **B2** (token, para `GET /team`). O **B1** está resolvido por inteiro: `selos/` e
`templates/` moram **neste** repo, `lerSelo(slug)` lê da raiz do pacote, e os deltas commitam e
empurram para o `master` sem PR (B1c).

| # | Tarefa | Pronto quando |
|---|---|---|
| 1.1 | `core/selos/schema.ts`: `zod` do `selos.yaml` com mensagem em pt-BR dizendo **arquivo, selo e campo**; linha com menos de 3 caracteres **recusada**; selo achado sem diferenciar acento e maiúscula | Arquivo inválido falha apontando o campo; `A` como nome de linha é recusado |
| 1.2 | `core/selos/arquivo.ts`: `lerSelo(slug)` relendo o arquivo **a cada leitura**; escrita pela **Document API do `yaml`**; releitura + validação antes de salvar; recusa de marcador de conflito de merge | Teste: comentário de uso e âncora **sobrevivem** a um delta; meio arquivo com `<<<<<<<` é recusado |
| 1.3 | `core/selos/git.ts` (**▲5**): `estaSujo()`, `atrasDoRemoto()` **sem `fetch`**, `commitar(mensagem)`. Sem `push` | Teste em repositório temporário real: delta com arquivo sujo **recusa**; delta limpo gera **um** commit com `selo(logos): + Kevin em Design` e **não** dá `push` |
| 1.4 | `clickup_members` + `GET /team` + ferramenta `membros` (com `atualizar: true`); quem sai ganha `missing_since`, **não** é apagado | "o id 123456 era Kevin, visto por último em 02/10" é dizível |
| 1.5 | Porte 1:1 de `assignments.py`: `normalize`, `nameMatch` (`\b` + palavras em ordem), `resolveUsers` com **falha agregada**. Depois `importar_equipes_csv`, que resolve os nomes parciais do CSV e grava `{id, nome, rotulo}` (**▲1**) | Testes do §12 (`Gabriela Leal` ~ `Gabriela de Moraes Leal`; `Ana` **não** ~ `Mariana`; `Edicao` ~ `Edição`). **E a importação real roda**: cada ambiguidade de `Kevin`/`Emily`/`Isidoro`/`Caue` resolvida à mão e registrada no commit |
| 1.6 | Os 4 deltas de §4.4 + `listar_selos`/`ler_selo`, cada um terminando em commit | Delta **não apaga** o que não foi enviado; cada um gera um commit legível |
| 1.7 | `conferir_selos`: ids que sumiram, nomes que mudaram, linhas vazias, **e o aviso de arquivo sujo / atrás do remoto** | Pessoa fora do workspace aparece nas três listas certas |

**O risco real desta fase é 1.5, e é de dado, não de código.** As células do CSV têm nome parcial;
`Kevin`, `Emily`, `Isidoro` e `Caue` provavelmente resolvem para mais de um membro ou para nenhum.
Isso é trabalho humano de cadastro, com uma pessoa que conhece o time — reserve-o explicitamente,
porque ele não é paralelizável com o resto e é o que faz a fase 1 "demorar sem motivo aparente".

---

## 5. Fase 2 — Templates e plano

Entrega: `buildPlan` em TS, idêntico ao Python. Depende da fase 1 (os responsáveis vêm da grade).

| # | Tarefa | Pronto quando |
|---|---|---|
| 2.1 | `core/template/placeholders.ts`: porte de `render`/`names`, variável ausente falhando com frase | `names` devolve na ordem de aparição e sem repetir |
| 2.2 | `core/template/datas.ts`: `toMs` (**meio-dia local**), `addMonths` (limite de fim de mês), `MESES`, `DIAS_SEMANA` | `31/03 − 1 mês` = 28 ou 29/02; `toMs` casa com o golden sob `TZ=America/Sao_Paulo` (**▲2**) |
| 2.3 | `core/template/parse.ts` + `zod`: `list:` obrigatório; sem `kind:` **é** `kind: list`; `vars` tipadas de §5.2; `statuses` exigindo `open` primeiro e um `closed`; `custom_fields` com `name` e `type` | Os 5 templates de hoje parseiam **sem edição** |
| 2.4 | `core/template/vars.ts`: as 5 camadas de precedência, com **origem** por variável; `required` sem valor é erro, nunca string vazia | Um teste por camada, e a origem declarada em cada |
| 2.5 | `core/template/plano.ts`: `buildPlan` com `repeat` (`days_of_month`, `weekday_of_month` + `weekday`), rebase da data base das subtarefas, `due_in_months`, `checklists`, `subtasks`. `assign_by_selo` e a leitura compatível de `assign_by_team` (`file:` **ignorado com aviso no plano**) | — |
| 2.6 | **O teste de paridade, nos dois níveis de ▲1** | 5 templates × 5 selos: estrutura byte-idêntica ao golden, e `id → rotulo` reproduzindo `assignee_names` na mesma ordem |
| 2.7 | `validar_template` (ferramenta **e** passo de CI sobre `templates/*.yaml` + `zod` sobre `selos.yaml`); `listar_templates`/`ler_template`; `planejar` **sem custo ainda** (o custo é 3a), mostrando origem de variável e **qual linha do selo casou com qual tarefa** | Template inválido **não** passa no CI; o plano mostra que `Copy` casou com `Copy Combo` |

O item 2.7, segunda metade, é a mitigação da armadilha do "contém" (§4.3) — e é a parte do plano que
mais muda o dia a dia de quem revisa, por isso não fica para depois.

---

## 6. Fase 3a — Ler o ClickUp, e saber o custo (**▲4**)

Entrega: o cliente HTTP, o balde persistido e `planejar` com custo. **Nada escreve.**

| # | Tarefa | Pronto quando |
|---|---|---|
| 3a.1 | `core/clickup/client.ts`: `fetch` nativo, **ponto único**, `Authorization` **sem `Bearer`**, retry 3× em rede e 5xx, 429 esperando até `X-RateLimit-Reset` **clampado 1–60 s**, paginação por `last_page` | Testes com cliente falso e relógio falso; 429 espera até o `Reset` |
| 3a.2 | `core/clickup/balde.ts`: ~85/min sustentados, rajada de 1/4 do ritmo (porte do `cota.py`), **estado persistido na tabela `balde`**, e `X-RateLimit-Remaining` **rebaixando** a conta local | Balde **sobrevive a reinício do processo**; header menor que a conta local rebaixa |
| 3a.3 | `arvore` (cache curto) e `membros` ligados no cliente de verdade | Respondem com ids pelo token da pessoa |
| 3a.4 | `core/plano/custo.ts`: tarefas + 1 por lista + 1 se houver `statuses` + 1 por campo criado + 1 por conferência de campo herdado; `estimativa` a 85/min; `planejar` com o bloco de custo **como primeiro campo do texto** | **A conta bate com o número de chamadas que o cliente falso recebe**, nos 5 templates (é o teste que valida §8.1: 8 / 13 / 21 / ~28 / ~129) |
| 3a.5 | `plan_hash` (plano canônico + impressão digital do token) e a allowlist de destino (`CLICKUP_WRITE_SCOPE`, **padrão = só `90177957205`**) | Hash muda com o token; destino fora da lista é recusado com frase |
| 3a.6 | O teste de **teto de resposta** de §3.6, já aqui | `planejar` de `posts-instagram` inteiro cabe no orçamento do host mais restrito (o teste **mede caracteres** e falha acima) |

Pôr 3a.6 nesta fase, e não na 4, é de propósito: `posts-instagram` é 124 tarefas, e descobrir que o
plano não cabe no Claude Code **depois** de escrever o app é descobrir tarde.

---

## 7. Fase 3b — Aplicar

Entrega: criação real, assíncrona, retomável, registrada.

| # | Tarefa | Pronto quando |
|---|---|---|
| 3b.1 | `core/plano/node_id.ts`: `list/task[12]/sub[2]`, estável entre dois `buildPlan` do mesmo plano | Teste: replanejar dá os mesmos `node_id` |
| 3b.2 | `core/aplicar.ts`: nível a nível, `Promise.all` por nível, semáforo `min(trabalhadores, fichas)`, `_ensure_fields` por nome normalizado, `statuses` por `PUT override_statuses` **antes** das tarefas | Ordem de criação igual à do `apply_plan`; campo herdado é reusado, não duplicado |
| 3b.3 | Registro: `execucoes` + `execucao_itens` por **escrita**, com `node_id`, `clickup_id`, `estado ∈ ok/erro/incerto`. `POST` que falhou por tempo ou 5xx → **`incerto`**, nunca repetido cegamente | Registro gravado **inclusive em falha parcial**, com os ids criados |
| 3b.4 | `aplicar` devolvendo `execucao_id` **na hora** + execução em segundo plano no processo; `status_execucao` contando **requisições**; fila de uma execução ativa (trava no SQLite, válida entre dois processos) e a frase "atrás de uma execução de ~2min" | Segunda execução **entra na fila** em vez de concorrer |
| 3b.5 | `retomar_execucao`: replaneja, pula nó com `clickup_id`, reconcilia `incerto` com **uma** leitura da lista | **Matar o processo no meio de um `posts-instagram` e retomar não duplica nenhuma tarefa** |
| 3b.6 | `minhas_execucoes`, `manutencao` (`VACUUM INTO` datado, retenção de `chamadas` 90 dias, resumo), `chamadas` gravada por invocação de ferramenta, `resources` de §10.2 (**com ferramenta equivalente para cada um**) | Backup no primeiro boot do dia; todo recurso tem ferramenta |
| 3b.7 | Guardrails fechados: sem token a escrita recusa **com a frase que diz onde pôr o token**; `aplicar` sem `plan_hash` recusa; hash de outro token recusa; nenhum `pk_` no registro nem no log | Os testes de guardrail de §12 verdes |
| 3b.8 | Integração real **atrás de flag**, só em `90177957205`, apagando o que criar — incluindo o contrato dos dois endpoints não documentados | Uma lista real criada e apagada |

---

## 8. Fase 4 — As dashes

**Só começa se B3 deu verde.** Entrega: as 4 views de §3.3.

| # | Tarefa | Pronto quando |
|---|---|---|
| 4.1 | `vite` + `vite-plugin-singlefile`, tokens `--cu-*` embutidos, **zero origem externa**; `registerAppResource` com `text/html;profile=mcp-app`; **sem `ui.domain`** | Teste: o HTML não tem `src=` nem `href=` externo |
| 4.2 | `plano` — custo na linha de cima, árvore, datas legíveis, responsáveis por nome, **qual linha casou com qual tarefa**, origem de variável, e o botão que chama `aplicar` com o `plan_hash` | Renderiza; `app.connect()` antes do handler; altura não-zero |
| 4.3 | `execucao` — progresso em requisições por `callServerTool('status_execucao')`, **sem gastar ficha do ClickUp** | Atualiza sem tocar a API |
| 4.4 | `selo_grade` — grade clicável chamando **exatamente os 4 deltas** da fase 1 | Nenhuma segunda implementação de escrita |
| 4.5 | `conferencia` — a deriva em tabela, com ação de corrigir por linha | — |
| 4.6 | **O teste de §3.4, para cada ferramenta com `_meta.ui`**: o `content` de texto **sozinho** contém os campos essenciais | Verde; e as mesmas ferramentas respondem completas **no Claude Code e num terceiro host** |

Primeira página + agregado na resposta inicial; detalhe por `callServerTool` (§3.2).

---

## 9. Caminho crítico

```
B1 ✔ (repo privado, repo único, master sem trava de push — 23/10)

B2 (token)    ──┬──> F1 (selo) ──> F2 (plano+paridade) ──> F3a (ler+custo) ──> F3b (aplicar)
F0 (fundação) ──┘   0.1 ✔                                                           │
   └── 0.7 goldens (fazer já)                                                       │
   └── 0.8/B3 teste de 10 min ──────────────────────────────> F4 (apps) <────────────┘
```

Dá para paralelizar pouco, e vale dizer onde: **0.7 e 0.8 são independentes de todo o resto** e
podem sair hoje; **1.5 (a resolução dos nomes do CSV)** é trabalho humano que roda em paralelo com
1.1–1.3; e **3a.1/3a.2 (cliente e balde)** não dependem da fase 2 — se houver duas frentes, é aí que
a segunda rende.

Sequência recomendada para a próxima sessão, já com a 0.1 feita: **0.7 → 0.8 → 0.2 → 0.9**. As duas
primeiras entregam a especificação executável e a resposta que destrava a fase 4, antes de haver
qualquer código para manter.

---

## 10. Riscos, e o que se faz com cada um

| Risco | Probabilidade | Plano B |
|---|---|---|
| Paridade falhando por data/fuso | **alta** se `TZ` não for pinado | ▲2. Um teste que falharia em UTC é a guarda |
| Nomes do CSV sem resolução limpa (fase 1.5) | **alta** — as células têm nome parcial | Resolver à mão, registrar no `rotulo` (▲1), e deixar `conferir_selos` como o lugar onde isso volta a aparecer |
| App não renderiza (issue #165) | média | §3.5: nada do núcleo é afetado, fase 4 espera. **Não** construir HTTP+SPA para contornar |
| Par de versões `ext-apps` × `server`/`core` incompatível no `pnpm install` | média | Cair para `ext-apps@1.7.5` + `@modelcontextprotocol/sdk ^1.24.0` (§9.2 já prevê). Decidir no install, não antes |
| Fase 3b maior que o previsto | média | ▲4 já a cortou pela metade. Dentro dela, a ordem é 3b.1→3b.5 (retomada) **antes** de 3b.6–3b.8 |
| `resource templates` (`clickup-mcp://templates/{slug}`) não suportado na versão instalada | média | §10.2 já marca como a conferir. Toda leitura tem ferramenta equivalente, então o custo é zero |
| **Cadastro de equipe num repo pessoal** (B1a): quem não for convidado como colaborador não tem grade nenhuma, e o convite é um a um | **alta** — é certeza, não risco: acontece no dia em que a segunda pessoa usar o produto | Convidar as quatro pessoas com escrita antes da fase 1 terminar. Se virar atrito, transferir o repo para a `LOGOS-Editora` — é uma operação do GitHub e **não** muda nada do código |
| Teto de 100 req/min diferente do suposto (§14, questão 2) | baixa | O balde lê o número de uma env; os headers corrigem o resto. Medir na primeira execução real de 3b.8 |

---

## 11. O que este plano **não** cobre, de propósito

A fase 5 do §13 inteira (`kind: container`, rotinas, `.mcpb`, chaveiro, `exportar_procedencia`,
proxy stdio↔HTTP, template nativo) — cada item com gatilho próprio, e nenhum presente hoje. E as
questões 6 e 7 do §14 (o dashboard Python ler o arquivo daqui, e o corte da escrita do Python), que
são trabalho **no outro repo** e não acontecem por estarem escritas aqui.
