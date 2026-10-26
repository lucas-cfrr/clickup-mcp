# Plano de implementação — `clickup-mcp` v3

23/10/2026 · deriva do [`ESCOPO-V3.md`](docs/ESCOPO-V3.md) e **não o re-decide**. Onde este plano
discorda ou acrescenta, está marcado com **▲** e tem o motivo escrito — são **treze** pontos, todos
achados de inspeção do código real (`clickup-cli`) ou da implementação das fases 0 a 3b, não opinião.

**Fase 0 encerrada em 26/10/2026, por decisão**, com o código completo (44 testes verdes, CI verde,
as quatro guardas reprovando violação plantada). **F2 e F3 do §3.1 ficaram abertos de propósito** — o
F2 (teste de dez minutos) só adia a fase 4, e o F3 é decisão de repo, não código. A fase 0 rendeu
três achados: **▲6**, **▲7** e **▲8**.

**Fases 1, 2, 3a e 3b FECHADAS em 26/10/2026.** **379 testes** (376 + 3 atrás da flag de integração),
seis guardas, **vinte ferramentas** e **três recursos**. Marcos: a **paridade com os 21 golden files**
(fase 2), o **custo conferido contra um simulador de chamadas** (3a), **matar no meio de um
`posts-instagram` e retomar sem duplicar** (3b.5) e a **integração real** criando e apagando (3b.8).

**E a 3b.9, que não estava no plano:** o primeiro uso real do produto, por um agente num host de
verdade, rendeu dois defeitos que nenhuma inspeção pegaria — a **rajada do balde acima do teto** e a
**falta de uma forma de esperar**, que fez o agente rodar treze `sleep` em shell. Os dois estão
consertados e virados em teste, e o segundo rendeu o **▲13**.

As fases renderam os **▲9** a **▲13**. Só falta a **fase 4** (as dashes), que **depende do F2** — o
teste de dez minutos.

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
| **B1c — a proteção do `master`** | **Checks obrigatórios para mergear PR; `master` aceita push direto** — e, descoberto na fase 0, **a metade obrigatória não é configurável neste repo**: ver ▲8 | O CI roda em `pull_request` **e** em `push` no `master`, que é a parte que funciona e a que importa mais |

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

1. **O CI roda em `push` no `master` também**, não só em `pull_request` (tarefa 0.6, **feita**). Um
   delta de selo não quebra `typecheck`, mas um push direto de código quebraria em silêncio — e o
   ponto de abrir mão da trava é não ficar sem o aviso. Isto é o que de fato protege, ver ▲8.
2. ~~O ruleset é configurado dentro da 0.6~~ → **não é configurável**: ▲8.
3. **A tarefa 1.7 encurta**: `conferir_selos` avisa sobre o `master`, como o §4.1 escreveu. A
   alternativa descartada (deltas numa branch `selos/*` que alguém mergeia) exigiria que o aviso
   falasse de **branch** em vez de `master` — é o trabalho a mais que essa decisão evita.

### B2 — O token · **RESOLVIDO em 23/10/2026**, e o que ele revelou

Token registrado em `~/.config/clickup-mcp/token` com **modo 600**, aceito no boot, impressão
digital `pk_…0a0e3434ff31`. Conferido contra a API de verdade, e as três respostas valem mais que a
pré-condição que destravaram:

| Verificação | Resultado |
|---|---|
| `GET /team` | **200**, workspace **BARCA** (`90171493163`), **73 membros**, 694 ms |
| `GET /space/90177957205` | **200**, nome **"Teste Lucas"** — o space de testes do padrão da allowlist existe e responde (§14, questão 3) |
| Cabeçalhos de rate limit | **`x-ratelimit-limit: 100`** — o teto é o suposto, e **o plano do workspace não o subiu**. Responde a **questão 2 do §14**, que o escopo mandava conferir antes de investir em §8.10 |

E a verificação que mais muda o plano: **os 20 nomes do `equipes.csv` resolvem todos sozinhos**
contra os 73 membros reais, com **zero ambíguos e zero ausentes** — rodando o próprio
`resolve_users` do `cucli` contra o `GET /team` de hoje. O `_name_pattern` dá conta dos nomes
parciais: `Kevin → Kevin Camargo`, `Isidoro → Matheus Isidoro`, `Caue → Caue Demarchi`,
`Miguel Morae → Miguel Moraes`, `Gabriela Leal → Gabriela de Moraes Leal`.

Duas consequências:

1. **O maior risco da fase 1 desapareceu** (ver §10): a tarefa 1.5 não precisa de uma sessão de
   cadastro humano. A importação do CSV roda e acerta sozinha — o que resta é **conferir** as 20
   linhas, não decidi-las.
2. **O `rotulo` de ▲1 ficou mais justificado, não menos**: `Emily` e `Emily Lima` são duas células
   do CSV que apontam para **a mesma pessoa** (`Emily Lima`, id 308646478). Sem guardar o rótulo de
   origem, a projeção `id → nome` não consegue reproduzir o `assignee_names` do golden, que traz os
   dois textos diferentes.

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

### ▲6 — A tabela de custo do §8.1 supõe um mês de 31 dias

Conferido contra os 21 golden files, e a fórmula do escopo está **certa** — as constantes é que são
de um mês específico:

| Template | nov/2026 (30 dias, 4 quintas) | §8.1 do escopo | Causa |
|---|---|---|---|
| `sprint` / `conteudo-do-mes` / `box-do-mes` | 8 / 13 / 21 | 8 / 13 / 21 | — |
| `videos-youtube` | **23** | ~28 | `weekday_of_month` com `quinta`: nov/2026 tem **4**, o escopo contou 5 |
| `posts-instagram` | **125** | ~129 | `days_of_month`: nov/2026 tem **30** dias, o escopo contou 31 |

A fórmula conferida está em `tests/golden/README.md`. **Consequência para a tarefa 3a.4:** o
critério de pronto não pode ser "a conta bate com 8/13/21/28/129", e sim **"a conta bate com o
número de chamadas que o cliente falso recebeu, no mês do teste"** — com fevereiro e um mês de 31
dias entre os casos, porque é aí que uma fórmula errada passaria desapercebida num mês só.

### ▲7 — O §6 do escopo se contradiz sobre `execucoes` ser append-only

O §6 diz que as três tabelas de registro são append-only "por dois gatilhos (`sem_update`,
`sem_delete`; em `chamadas`, só `sem_update`)". Mas a própria `execucoes` tem `status`
(`planejada → aplicando → concluida`), `requisicoes` (o contador que `status_execucao` lê) e
`terminada_em`: com `sem_update` ela não poderia progredir, e a execução assíncrona de §8.4 seria
impossível.

**Resolvido no `schema.sql` com um gatilho de UPDATE restrito**, em vez de proibido: `execucoes`
aceita `UPDATE` **só** de `status`, `requisicoes` e `terminada_em`. Qualquer outra coluna reescrita
aborta com frase — porque `template`, `template_sha`, `selo`, `vars`, `plan_hash`, `destino`,
`dry_run` e `token_fp` são o que a procedência **afirma**, e reescrevê-los é apagar o que aconteceu.
É mais forte que o `sem_update` do escopo e mais honesto que não ter gatilho nenhum. Testado em
`tests/schema.test.ts`.

### ▲13 — Dar progresso sem dar **espera** empurra quem chama para o `sleep`

Isto não é teoria: aconteceu em 26/10/2026, no primeiro uso real do produto. O desenho da 3b.4 —
`aplicar` devolve na hora e o progresso se lê por `status_execucao` — está certo e segue de pé. O que
faltava era a outra metade: **nenhuma das duas ferramentas sabia esperar**, e o MCP não tem "bloqueie
até terminar".

A única primitiva de espera que sobra para um agente é o shell do host. O dele **bloqueia `sleep` em
primeiro plano** e recomenda um `Monitor`; ele procurou o `Monitor`, caiu no `sleep` em segundo plano —
que retorna na hora — leu "ainda aplicando", concluiu que a espera tinha sido curta e **dobrou a
dose**, de 100 s até 600 s. Treze shells, onze leituras em dois minutos, nove tarefas órfãs.

**A lição, que vale além desta ferramenta: uma resposta que pede para o modelo voltar depois precisa
dizer como voltar.** O texto do `aplicar` e do `status_execucao` hoje diz o parâmetro, o número e, em
letras, "não use `sleep`" — porque sem isso quem chama inventa, e o que se inventa é pior que o
que se pede.

**Por que 20 s de padrão e 50 de máximo**, e não um número qualquer: o maior dos templates "pequenos"
é o `videos-youtube`, com ~17 s, e o tempo-limite de chamada do SDK é **60 s**
(`DEFAULT_REQUEST_TIMEOUT_MSEC`), com hosts que podem usar menos (§3.6 diz "os outros, desconhecido").
O piso vem do primeiro, o teto do segundo. Com isso **quatro dos cinco templates resolvem numa chamada
só**, e o `posts-instagram` precisa de quatro — contra treze shells.

### ▲12 — A "fila" do §8.6 é **recusa com informação**, não espera

O §8.6 pede "uma execução ativa, com a seguinte **na fila** e dizendo o que está esperando". A
palavra "fila" sugere que a segunda espera e então roda. **Num servidor stdio isso não existe:**
esperar dois minutos dentro de uma chamada de ferramenta estoura o tempo do host, e não há daemon
para disparar a segunda quando a primeira terminar — o processo só vive enquanto o host vive (§2.4).

**Então a segunda execução não começa e recusa dizendo atrás de quem está e quanto falta** — que é,
literalmente, a frase que o §8.6 pedia ("atrás de uma execução de ~2min"). O que se perde é o
disparo automático; o que se ganha é que a recusa chega em milissegundos, com o `execucao_id` da
outra para acompanhar. Quem quiser a segunda chama de novo quando a primeira terminar.

### ▲11 — O balde conta por **tentativa**, não por chamada lógica

O `cota.py` consome uma ficha por `request` e **não conta as repetições internas** — está escrito lá
em voz alta ("as novas tentativas internas não contam"). Faz sentido no serviço Python, onde a
repetição é rara e o balde protege uma cota compartilhada com folga.

**Aqui cada tentativa consome ficha**, porque cada tentativa é uma requisição de verdade no teto do
ClickUp. Numa sequência de 5xx — exatamente quando o retry dispara — não contá-las é como o balde
deixa de proteger no momento em que ele mais precisaria. E o custo disso é **zero na prática**: o
recuo exponencial espera 1 s, 2 s e 4 s, e nesse tempo o balde repõe mais fichas do que as
tentativas gastaram. O teste mede isso: três tentativas deixam o balde em 20 de 21, não em 18.

### ▲10 — O nó do plano separa o corpo da API do metadado

No Python o nó do plano é **um dicionário só**, misturando o corpo que vai para a API com `subtasks`,
`checklists` e `assignee_names` — que **não são campos da API**: subtarefa e checklist são outras
chamadas, e `assignee_names` é resolvido em id no `apply_plan`. Funciona porque o `apply_plan` sabe,
de cor, quais chaves remover antes de cada `POST`.

**Aqui o nó separa `corpo` de orquestração (`subtasks`, `checklists`) e de metadado (`atribuicao`,
`assignees`).** Três ganhos concretos, nenhum estético: o `aplicar` da 3b não precisa saber quais
chaves remover; o plano carrega **qual linha do selo casou com a tarefa**, que o §4.3 exige e que no
formato plano não teria lugar; e a paridade com o golden passa a ser uma **projeção explícita**, que
é exatamente o que o ▲1 já pedia em palavras.

**Consequência para a 2.6, e vale ser preciso:** o ▲1 diz "byte-idêntico ao golden". A comparação
implementada é **igualdade profunda do plano projetado**, não dos bytes do YAML — reproduzir a
formatação do PyYAML (que não indenta sequência) seria testar o serializador, não o porte. O que a
igualdade profunda não cobre é a **ordem das chaves** de cada objeto, que não importa para a API.

### ▲9 — O cliente do ClickUp nasce na **1.4**, não na 3a.1

O §13 e a tarefa 3a.1 põem o cliente HTTP na fase 3a. Mas a **1.4 precisa do `GET /team`**, e as duas
saídas eram escrever um `fetch` solto no cache de membros (dois caminhos de rede, e metade do produto
sem balde quando o balde chegar) ou criar o ponto único já.

**Criado já**, em `core/clickup/client.ts`, com o que é definitivo e não muda em 3a.1:
`Authorization` **sem `Bearer`**, `fetch` **injetável** (é o que permite testar 429 e retry sem rede
nem relógio de verdade), contador de requisições, e status virando frase — 401 é problema de token,
404 é de id, 429 é de ritmo, três ações diferentes para quem leu. O que a **3a.1 acrescenta neste
mesmo arquivo**: retry 3×, espera pelo `X-RateLimit-Reset` e paginação por `last_page`. As frases de
429 e 5xx já dizem que o automático vem de lá, para o aviso não parecer bug.

### ▲8 — Em repo privado de conta pessoal, **não existe** branch protection

Descoberto ao executar a tarefa 0.6, depois do primeiro CI verde. As duas APIs respondem a mesma
coisa:

```
POST /repos/lucas-cfrr/clickup-mcp/rulesets                  → 403
PUT  /repos/lucas-cfrr/clickup-mcp/branches/master/protection → 403
"Upgrade to GitHub Pro or make this repository public to enable this feature."
```

Branch protection e rulesets, em conta **pessoal**, só valem para repo **público** ou com **GitHub
Pro**. É uma consequência de **B1a** (dono pessoal + privado) que nem o escopo nem este plano
previram — o §9.3 do escopo pede "checks obrigatórios para mergear" como se fosse sempre possível.

**O que isso muda, e o que não muda.** Não muda a metade que importa: o CI roda em `pull_request` e
em `push` no `master`, então todo código passa por `typecheck`, `lint`, as quatro guardas, `build` e
`test`, e um PR vermelho é visível antes do merge. O que se perde é a **impossibilidade** de mergear
vermelho — passa a ser convenção, e no v3 isso já era quase verdade: o próprio §9.3 admite que a
regra de idioma "honestamente não tem guarda automática".

Quatro saídas, em ordem de custo:

| Saída | Custo | Observação |
|---|---|---|
| **Aceitar** (recomendado para agora) | zero | O CI vermelho é visível e roda em push. É o estado atual |
| **`pre-push` local** rodando `pnpm check && pnpm typecheck && pnpm test` | friction em cada push, inclusive nos deltas de selo (~7 s) | Enforcement de verdade, mas do lado de quem empurra. Decidir junto com a fase 1, quando os deltas começarem a empurrar de fato |
| **Transferir para a `LOGOS-Editora`** | uma operação no GitHub, zero código | Dá ruleset se o plano da org permitir, e resolve **de uma vez** o risco de §10 (convidar colaborador um a um). É a saída que resolve dois problemas |
| **GitHub Pro / repo público** | decisão de compra / de exposição | Fora do que este plano decide |

---

## 3. Fase 0 — Fundação local

Entrega: um servidor stdio que acopla em três hosts e responde `meu_acesso`. Nada de ClickUp ainda.

| # | Tarefa | Pronto quando |
|---|---|---|
| 0.1 | **FEITA**: repo privado `lucas-cfrr/clickup-mcp`, `master` rastreando `origin`, `.gitignore`, e os quatro documentos em `docs/` | ✔ |
| 0.2 | **FEITA**: pacote único, Node `>=22.22.0`, TS `7.0.2`, `vitest 4.1.12`, `oxlint`, **`oxfmt`**, `zod 4.3.6`, `pino 10.4.0`, `yaml 2.9.1`, MCP `server`/`core` **2.3.1**. O §9.2 estava certo nas versões; **o `ext-apps` fica para a fase 4** (a capacidade de UI é declarada sem ele) e **o `biome` saiu**: o binário não roda nesta máquina (NixOS sem `nix-ld`) | ✔ · `docs/dependencias.md` tem uma linha por dependência e as duas divergências com motivo |
| 0.3 | **FEITA, sem stubs vazios**: existe o que tem código (`src/core/erros.ts`, `src/lib/{logger,config,fingerprint,db,host}.ts`, `src/mcp/{server,capacidades,tools}`). `src/apps/` nasce na fase 4 — arquivo `TODO` vazio é ruído que o git nem rastreia | ✔ `pnpm typecheck` limpo |
| 0.4 | **FEITA**, mais `host.ts` (identifica o host e carrega o teto de resposta dele, §3.6) e `verificarBoot()` — a recusa de modo frouxo acontece **no boot**, antes de o transporte conectar, não quando a primeira ferramenta pede | ✔ modo `644`/`640`/`666`/`604` recusados com frase que diz `chmod 600`; ✔ o boot morre com código 1 e a frase em `stderr`, e **ausência** de token não derruba; ✔ `meu_acesso` sem o valor em nenhum campo |
| 0.5 | **FEITA**, mais `trava_execucao` (§8.6) e o gatilho de UPDATE restrito de **▲7** | ✔ 10 testes contra o schema real em arquivo temporário; `INTEGER` não aceita `'banana'`, `foreign_keys` provado ligado, `node_id` duplicado recusado |
| 0.6 | **FEITA, com o ruleset impossível**: as quatro guardas em `scripts/`, CI em `pull_request` + `push` no `master` com `TZ` pinado, **verde** no commit `4a47c7e`. O ruleset **não é configurável** neste repo (▲8) | ✔ `tests/guardas.test.ts` planta a violação e afirma a reprovação, nas quatro guardas · ✔ CI verde · "um PR vermelho não mergeia" **não é verificável** (▲8) |
| 0.7 | **FEITA**: **21** arquivos (não 25 — o `sprint` não tem `assign_by_team`, então não varia por selo), do commit `e353ccc` do `clickup-cli`, `TZ=America/Sao_Paulo`, `--start 2026-11-01`. Mais `SHA256SUMS` e `tests/golden.test.ts`, porque o formatador os reescreveu uma vez | ✔ o `README` permite regerá-los idênticos; o teste reprova qualquer alteração |
| 0.8 | **B3** O teste de dez minutos do §3.5: app de exemplo em stdio no Claude Desktop | O resultado está **escrito no `README`** com as versões |
| 0.9 | **FEITA no código**: `serveStdio`, `meu_acesso`, capacidade `io.modelcontextprotocol/ui` declarada (confirmada no `initialize` por teste), trechos de config dos quatro hosts no `README` | ✔ handshake JSON-RPC completo num processo filho · **falta** acoplar de verdade nos três hosts |
| 0.10 | **FEITA**: `CLAUDE.md` com **quatro** armadilhas — as três previstas mais o meio-dia local / `TZ` (▲2), que é a que mais custa tempo quando morde | ✔ |

**O teste de `stdout` de §12 entrou aqui, não depois** (`tests/stdout-limpo.test.ts`): processo
filho, três mensagens JSON-RPC, falha se `stdout` receber byte que não seja JSON-RPC — e também em
nível `debug`, que é como `pino-pretty` ligado por engano apareceria.

### 3.1 O que falta para FECHAR a fase 0

**O código está completo.** 44 testes verdes, CI verde, as quatro guardas reprovando violação
plantada. O que resta são três itens, e nenhum é código:

| # | O que | Quem | Como se sabe que fechou |
|---|---|---|---|
| **F1** | **Acoplar nos três hosts** e rodar `meu_acesso` em cada um: Claude Code, Claude Desktop e um terceiro (Cursor ou VS Code). Os quatro trechos de config estão no `README` | só na máquina de alguém | `meu_acesso` responde impressão digital nos três. O handshake está provado em processo filho; o que o host de verdade acrescenta é surpresa de caminho absoluto, de `node` fora do `PATH` do app e de permissão |
| **F2** | **Tarefa 0.8 (B3), o teste de dez minutos**: app de exemplo em stdio no Claude Desktop | só na máquina de alguém, com o Desktop | Os três campos do fim do `README` preenchidos (data, versão do Desktop, resultado). **É o que destrava ou adia a fase 4 inteira** |
| **F3** | **Decidir o ▲8**: aceitar sem branch protection, pôr um `pre-push`, ou transferir o repo para a `LOGOS-Editora` | decisão | Está escrito aqui. A de melhor retorno é a transferência: resolve o ruleset **e** o risco de §10 (convidar colaborador um a um para a grade de selo) |

O **B2 está resolvido** (token registrado e conferido contra a API), então **a fase 1 está
destravada** assim que a 0 fechar.

**Fechado em 26/10/2026, com F2 e F3 abertos.** O que o F1 entregou: o Claude Code está acoplado e
`meu_acesso` responde a impressão digital nele, inclusive por `.mcp.json` de projeto (conferido em
`~/teste-mcp`, com o handshake completo e `stdout` só JSON-RPC). **Claude Desktop e Cursor não estão
instalados nesta máquina**, então as outras duas pernas do F1 e o **F2 inteiro** continuam esperando
uma máquina com eles — e o F2 é o que destrava ou adia a fase 4. O **F3** segue por decidir; nada da
fase 1 depende dele.

---

## 4. Fase 1 — Selo

Entrega: a grade dos 5 selos em YAML versionado, editável por delta, com a deriva conferível.
Depende só de **B2** (token, para `GET /team`). O **B1** está resolvido por inteiro: `selos/` e
`templates/` moram **neste** repo, `lerSelo(slug)` lê da raiz do pacote, e os deltas commitam e
empurram para o `master` sem PR (B1c).

| # | Tarefa | Pronto quando |
|---|---|---|
| 1.1 | **FEITA**, mais três recusas que o escopo não pedia e que o cadastro paga: dois selos que são o mesmo sem acento (seriam ambíguos em `lerSelo`), duas linhas que são a mesma sem acento (casariam com a mesma tarefa) e id repetido na mesma célula. As frases de tipo saem em pt-BR pelo **locale `pt` do `zod`**, e o formatador acrescenta o que o `zod` não sabe — arquivo e selo. Campo desconhecido é **recusado** (`z.strictObject`): num arquivo editado à mão, `rotulos:` por `rotulo:` silenciosamente ignorado é pior que erro | ✔ 20 testes; a validação junta **todos** os problemas, não só o primeiro |
| 1.2 | **FEITA**, mais `selos/selos.yaml` nascido com os 5 selos × 6 linhas **vazias** — quem preenche é a 1.5. O primitivo sem git (`editarArquivoDeSelos`) e o delta com commit (`editarSeloComCommit`) são funções separadas de propósito: é o que torna o arquivo testável sem repositório | ✔ comentário de uso **e âncora** (`&time_copy`/`*time_copy`) sobrevivem ao delta; conflito de merge recusado com o número da linha; delta que produziria cadastro inválido **não chega ao disco** |
| 1.3 | **FEITA**. Dois achados de implementação, os dois pegos por teste e nenhum dedutível do escopo: `GIT_DIR`/`GIT_WORK_TREE` **herdados** apontam para outro repositório e o `-C` não os sobrepõe (e zerá-los com string vazia faz todo comando falhar, porque o git as trata como definidas); e `rev-parse --git-path FETCH_HEAD` devolve caminho relativo à **raiz do repo**, então sem `resolve()` a data da última busca vinha do `.git` de quem chamou | ✔ 8 testes em repositório temporário real, com remoto `--bare`: sujo **recusa**; delta limpo gera **um** commit `selo(logos): + Kevin em Design`, leva **só** o cadastro mesmo com código no índice, e o remoto **continua no primeiro commit** (a prova de que não houve `push`); `atrasDoRemoto` vê 0 antes do `fetch` e 1 depois |
| 1.4 | **FEITA**, mais o cliente nascendo como ponto único em `core/clickup/client.ts` (**▲9**) e a contagem de **convite pendente**: o `GET /team` real trouxe 74 entradas, 72 com `username` e 2 só com e-mail (convite não aceito). Elas ficam fora do cache — não dá para atribuir tarefa a quem não entrou — mas o número é **dito** na resposta, porque "o workspace tem 74 e o cache tem 72" é a pergunta que alguém faria depois. O padrão é responder do cache: `atualizar: true` é que gasta a requisição | ✔ 23 testes com cliente falso e relógio fixo; "o id 1 era Kevin Camargo, visto por último em **02/10/2026**" é dizível (com ano — o exemplo do escopo omite, e num cadastro que dura mais de um ano isso é ambíguo); quem volta limpa o `missing_since`; marcar ausente duas vezes **não** muda a data da primeira; token que alcança menos workspaces **não** marca meio cadastro como ausente · ✔ conferido contra a API real: 1 requisição, 72 membros, `procurar 'Kevin'` → `101321611 Kevin Camargo` |
| 1.5 | **FEITA**. O porte está em `core/selos/nomes.ts` (`dividirNomes`, `padraoDeNome`, `resolverUsuarios`), o CSV em `core/selos/csv.ts` com parser RFC-4180 à mão (BOM, `CRLF` e célula com vírgula entre aspas — o arquivo é editado no Sheets, e `split(',')` passaria hoje e erraria no dia em que alguém escrevesse `"Souza, Ana"`), e a importação em `core/selos/importar.ts`. **A prévia é o padrão**: `aplicar: true` é que escreve e commita. O `rotulo` é gravado **só quando difere** do nome de hoje — repetir o mesmo texto duas vezes por pessoa é ruído num arquivo que gente lê. O CSV **fica no `clickup-cli`** e entra por caminho: é migração que roda uma vez, e copiar o arquivo para cá criaria uma segunda cópia para divergir | ✔ 24 testes, com os três do §12 (`Gabriela Leal` ~ `Gabriela de Moraes Leal`; `Ana` **não** ~ `Mariana`; `Edicao` ~ `Edição`) · ✔ **a importação real roda**, contra o `equipes.csv` e os 72 membros de hoje: **30 células, 31 atribuições, 19 pessoas, zero ambíguos e zero não encontrados** — nenhuma resolução à mão foi necessária, como o B2 previu. Os **20 rótulos distintos do CSV → 19 pessoas** confirmam o ▲1 na prática: `Emily` e `Emily Lima` são a mesma pessoa (id 308646478) |
| 1.6 | **FEITA**, em `core/selos/deltas.ts` + `mcp/tools/selos.ts`. Três comportamentos que são decisão: pedir o que já está lá devolve `mudou: false` **sem commit** (delta idempotente é o que deixa o app `selo_grade` clicar duas vezes); atribuir em linha que não existe **recusa** listando as linhas, porque com o casamento por "contém" uma linha `Copyx` nunca casaria com nada e o sintoma apareceria só no plano de alguém; e atribuir quem **saiu** do workspace recusa com a data, enquanto **desatribuir funciona** para quem saiu — é o caso mais comum, e é o que a 1.7 vai mandar corrigir. A resposta de cada delta traz a célula **depois** da mudança | ✔ 20 testes em repositório temporário real · ✔ delta **não apaga** o que não foi enviado, e `addIn` preserva até **comentário pendurado numa pessoa** da mesma célula · ✔ cada um gera commit legível (`selo(logos): + Gabriela Leal em Design`) · ✔ um defeito que só teste pega: atribuir por id gravava `rotulo: '1'` — id como texto de origem, que ninguém digitou e que faria a projeção `id → rotulo` do ▲1 devolver número |
| 1.7 | **FEITA**, em `core/selos/conferencia.ts` + `mcp/tools/conferir_selos.ts`. As três listas saem **separadas** porque a ação é diferente em cada uma — id que desapareceu se tira, nome que mudou se atualiza, linha vazia pode ser intencional — e cada uma vem com a ação dela no texto. Quatro decisões: cache vazio é **recusa** (senão a conferência reportaria o cadastro inteiro como morto, e alguém desatribuiria 31 pessoas de verdade); "nome mudou" vale **só para quem está** no workspace, porque para quem saiu o nome de ontem é a informação útil; **linha vazia não deixa o cadastro fora de ordem**, que é o que impede um alarme que soa sempre; e o aviso de git diz **de quando** é o número, porque a leitura não dá `fetch` (▲5) | ✔ 10 testes em repositório temporário real com remoto `--bare`: pessoa fora do workspace aparece **só** em desaparecidos, `id` que nunca esteve no cache é distinguido de quem saiu, e o aviso de "atrás do remoto" aparece **só depois** de um `fetch` explícito, com a data · ✔ conferido contra a grade real: 31 atribuições, cadastro em ordem · ▲ o "**no primeiro uso do dia**" do §4.3 **não** entrou: precisa de onde gravar a última execução, e vai junto com `manutencao` (3b.6), que já tem a maquinaria de primeiro boot do dia |

~~O **risco real desta fase é 1.5**~~ → **não se materializou, e agora está medido duas vezes:** o
B2 mediu com o `resolve_users` do Python em 23/10, e a importação em TS mediu com o porte em 26/10 —
**20 de 20 rótulos resolvem sozinhos**. A sessão de cadastro humano que este parágrafo reservava não
foi necessária.

**O que a 1.5 descobriu no lugar, e que nenhuma inspeção pegaria:** o `yaml` embrulha linha em 80
colunas por default, e isso partia `Gustavo Sanches Moreira Osório` em **cinco** linhas — anulando a
decisão de "uma pessoa por linha" (§4.1, diff legível) justamente para quem tem nome comprido, que é
metade do cadastro. Resolvido com `toString({ lineWidth: 0 })`, e com um teste que planta um nome
longo e afirma que ele cabe numa linha.

---

## 5. Fase 2 — Templates e plano

Entrega: `buildPlan` em TS, idêntico ao Python. Depende da fase 1 (os responsáveis vêm da grade).

| # | Tarefa | Pronto quando |
|---|---|---|
| 2.1 | **FEITA**. Porte 1:1. Variável ausente é **erro, nunca string vazia**: um `{{canal}}` que vira `''` cria lista com nome plausível, e nome plausível ninguém revisa | ✔ `nomesDeVariaveis` devolve na ordem de aparição e sem repetir; as nove variáveis dos 5 templates são achadas; a ordem das chaves do objeto é preservada, que é o que casa com o golden |
| 2.2 | **FEITA**, e com uma divergência de forma que paga: o dia é um registro `{ano, mes, dia}`, **não um `Date`**. É o porte fiel do `date` do Python e corta uma classe inteira de bug — `Date` carrega hora e fuso, e somar dias a partir da meia-noite erra em transição de horário de verão. Só `toMs` conhece fuso | ✔ `31/03 − 1 mês` = 28 **ou 29**/02 (há caso bissexto); `toMs` casa com os três valores de ms que estão no golden; e há um teste que afirma a **diferença de 3 h contra UTC** (▲2), para a falha dizer a verdade quando o `TZ` não estiver pinado |
| 2.3 | **FEITA**. O schema é **loose**, o oposto do `selos.yaml` — e os dois estão certos pelo mesmo motivo: no cadastro, chave desconhecida é erro de digitação de quem edita à mão; no template, é a API do ClickUp tendo mais campos do que este projeto conhece. Duas checagens que o Python só faria ao montar o plano entram aqui: `weekday_of_month` sem `weekday`, e `repeat` dentro de `repeat`. E os campos de dia aceitam **string**, porque `due_in_days` pode trazer `{{var}}` e o parse vem **antes** do render | ✔ os 5 templates de hoje parseiam **sem edição**, com `kind` ausente virando `list` e as âncoras (`&lp`/`*lp`) resolvidas · ✔ `kind: container` é recusado com a frase que diz que é §15, não com "valor inválido" |
| 2.4 | **FEITA**. Um teste por camada, com a origem declarada em cada (`argumento`, `template:por_selo`, `selo:<slug>`, `template:default`). Uma decisão que a paridade **obriga**: o valor de `{{selo}}` é o **nome do cadastro**, não o texto digitado — `planejar(selo: 'logos')` e `planejar(selo: 'Logos')` têm de produzir a mesma lista, senão o mesmo pedido escrito de dois jeitos cria duas listas diferentes | ✔ `required` sem valor é erro **agregado**, nunca string vazia; `from_selo: true` ganha a frase que diz **onde** o valor deveria estar; `type: date` com `default: today` vira a data, não a palavra |
| 2.5 | **FEITA**, com o nó do plano separando `corpo` de orquestração e metadado (**▲10**) | ✔ `repeat` nos dois modos, rebase da data base das subtarefas (é o que faz "Postagem" vencer no dia do post), `due_in_months`, `checklists`, `subtasks` · ✔ `assign_by_team` lido por compatibilidade, com o `file:` **ignorado e avisado no plano** |
| 2.6 | **FEITA — o teste que decide o porte passou.** 47 testes: os 21 goldens no nível 1 (plano sem responsáveis, idêntico) e os 20 com selo no nível 2 (projeção `id → rotulo` reproduzindo `assignee_names` na mesma ordem) | ✔ **submetido a mutação para provar que tem dentes**: com `--start` em dez/2026, **28 dos 47 reprovam**; com a projeção usando `nome` em vez de `rotulo`, reprovam **16** — exatamente os casos em que os dois diferem (os 4 do selo `teste` passam, porque lá o rótulo **é** o nome). Isso **re-prova o ▲1 empiricamente**: sem guardar o rótulo de origem, a paridade não fecha |
| 2.7 | **FEITA**, e o `check:templates` **passou a existir**: estava referenciado no `package.json` e o arquivo não existia, então `pnpm check:templates` falhava com `ENOENT`. Agora é a **sexta guarda**, roda no CI, e valida `buildPlan` com `"exemplo"` em cada variável **menos `dia` e `n`** — é o que faz uso de `{{dia}}` fora de uma repetição continuar dando erro em vez de passar com valor inventado | ✔ as três violações plantadas reprovam, numa **raiz temporária** (plantar em `templates/` deste repo quebrava outro arquivo de teste em paralelo — foi defeito antes de ser comentário) · ✔ o plano mostra que a linha `Edicao` casou com a tarefa `Edição`, com as duas grafias à vista |

O item 2.7, segunda metade, é a mitigação da armadilha do "contém" (§4.3) — e é a parte do plano que
mais muda o dia a dia de quem revisa, por isso não fica para depois.

---

## 6. Fase 3a — Ler o ClickUp, e saber o custo (**▲4**)

Entrega: o cliente HTTP, o balde persistido e `planejar` com custo. **Nada escreve.**

| # | Tarefa | Pronto quando |
|---|---|---|
| 3a.1 | **FEITA**. Três decisões: **`GET` e `PUT` repetem, `POST` de criação não** (§8.8) — repetir um `POST` que talvez tenha funcionado é como se cria tarefa duplicada, e o ClickUp não tem transação para desfazer; o **429 espera até o `Reset`, clampado 1–60 s** (sem o teto, um `Reset` absurdo pendura o processo; sem o piso, a repetição toma outro 429); e o **balde é consumido por tentativa, não por chamada lógica** (**▲11**) | ✔ 24 testes com cliente falso e **relógio falso** — sem ele, três tentativas levam 7 s de verdade e estouram o limite do vitest · ✔ 429 espera até o `Reset`, e os dois clamps têm caso |
| 3a.2 | **FEITA**, com uma mudança que o MCP local obriga: o relógio é **de parede**, não monotônico — é o único que sobrevive a reinício. O preço é poder pular (NTP), e por isso tempo negativo não repõe nada | ✔ o balde **sobrevive a reinício**: outro balde no mesmo banco vê a rajada gasta · ✔ `Remaining` menor rebaixa; **maior não levanta** (a conta local é o piso) · ✔ **só o 429 cria barreira de reset** — e isto foi um defeito antes de ser teste: o ClickUp manda `X-RateLimit-Reset` em TODA resposta, e tratá-lo como ordem de esperar faria o balde dormir até o fim do minuto depois de cada chamada bem-sucedida |
| 3a.3 | **FEITA**, e **rasa de propósito**: sem `space`, 2 requisições; com `space`, 3, porque a resposta de `/space/{id}/folder` já traz as listas de cada pasta. A árvore completa de um workspace com 27 spaces custaria ~55 requisições — mais da metade da cota de um minuto para encher a tela de quem queria um id. Cache curto **em memória**, não em tabela | ✔ conferido no real: **BARCA tem 27 spaces, em 2 requisições**, e o balde persistiu o gasto · ✔ `membros` e o cliente das ferramentas agora vêm **com balde ligado** |
| 3a.4 | **FEITA**, e o critério do ▲6 foi cumprido por um **simulador de chamadas** no teste: ele percorre o plano e faz, num cliente falso, a mesma sequência do `apply_plan`, e a conta tem de bater com o número de chamadas recebidas — **5 templates × 3 meses** (fevereiro, 30 e 31 dias). Quando a 3b.2 existir, o simulador passa a ser a **especificação** contra a qual ela é conferida | ✔ nov/2026 dá 8/13/21/**23**/**125**, e `posts-instagram` em **janeiro** dá exatamente os **129** do §8.1 — porque o escopo contou um mês de 31 dias. A fórmula estava certa; as constantes eram de um mês específico |
| 3a.5 | **FEITA**. O que entra no hash: a **impressão digital do token** entra (é o que faz `aplicar` recusar hash de outra pessoa) e **`nome`/`rotulo` das pessoas não**, só os ids — se alguém muda o `username` no ClickUp, o que vai ser criado é idêntico, e invalidar o plano por isso seria obrigar a replanejar por uma mudança que não muda nada | ✔ hash muda com o token e com o plano, e **não muda** quando só um nome muda · ✔ destino fora da lista recusado com a frase que diz o que está permitido e onde mudar · ✔ o destino é conferido **já no `planejar`**: descobrir que o space não é permitido depois de revisar 124 tarefas é descobrir tarde |
| 3a.6 | **FEITA**. O teste **mede caracteres** (texto + `structuredContent`) contra o host mais restrito — Claude Code, 80 mil | ✔ o `planejar` de `posts-instagram` inteiro cabe **com folga de uma ordem de grandeza**, inclusive com a árvore das 120 tarefas. O `limite` de 15 não existe por causa deste template; existe para o padrão não depender do tamanho do template de cada um |

Pôr 3a.6 nesta fase, e não na 4, é de propósito: `posts-instagram` é 124 tarefas, e descobrir que o
plano não cabe no Claude Code **depois** de escrever o app é descobrir tarde.

---

## 7. Fase 3b — Aplicar

Entrega: criação real, assíncrona, retomável, registrada.

| # | Tarefa | Pronto quando |
|---|---|---|
| 3b.1 | **FEITA**. Os ids são **posicionais, não por nome**, e isso é o ponto: o `box-do-mes` usa âncoras que repetem subtarefas com o MESMO nome em tarefas diferentes (`LP Box/Copy` e `LP Combo/Copy`), e id por nome faria a retomada confundir as duas | ✔ replanejar dá os mesmos `node_id`; os 23 nós do `videos-youtube` são únicos; a ordem enumerada é a de criação, nível a nível |
| 3b.2 | **FEITA**. A ordem é a do `apply_plan`, e cada passo tem razão — os `statuses` **antes** das tarefas é o que faz as 120 nascerem no primeiro status `open` em vez de no herdado | ✔ ordem de criação igual à do `apply_plan` · ✔ campo herdado é **reusado por nome normalizado**, não duplicado; tipo diferente e rótulo faltando **recusam**, porque a API não edita opções de campo · ✔ o semáforo limita as requisições em voo |
| 3b.3 | **FEITA**. `POST` que falha por rede ou 5xx é **`incerto`**; 4xx é `erro`, porque recusa não criou nada | ✔ registro gravado **inclusive em falha parcial**, com os ids do que deu certo · ✔ subtarefa de mãe que falhou fica registrada como erro, para a retomada saber que ela ainda não existe |
| 3b.4 | **FEITA**. A trava é **tabela e não variável**, porque duas janelas do host são dois processos com o mesmo token — e sabe reconhecer trava **órfã** pelo pid, senão um processo morto travaria o produto para sempre. A "fila" do §8.6 é realizada como **recusa-com-informação** (**▲12**) | ✔ a segunda execução **não** começa, e a resposta diz atrás de quem está e quanto falta · ✔ `status_execucao` conta requisições e **não gasta ficha** |
| 3b.5 | **FEITA, com a prova que o plano exigia.** O teste mata na 40ª tarefa de um `posts-instagram`, renasce com cliente novo (mas o ClickUp lembra o que existe), reconcilia com **uma** leitura da lista e termina as 125 escritas | ✔ **zero** chaves `(mãe, nome)` repetidas e **zero** nós com dois `ok`. A chave inclui a mãe de propósito: sem ela, `Copy` de `LP Box` e `Copy` de `LP Combo` seriam a mesma coisa · ✔ retomar com o plano mudado **recusa**, em vez de criar uma mistura dos dois |
| 3b.6 | **FEITA**. `VACUUM INTO` datado (`cp` com WAL ativo produz arquivo que pode não abrir), retenção de `chamadas` em 90 dias como **única exceção declarada** ao append-only, `chamadas` gravada por invocação dentro do `responder`, e os três recursos do §10.2 — o de execuções **agregado**, nunca linha crua | ✔ backup no primeiro boot do dia, e **só se o banco já existir** · ✔ a chamada de 2020 é apagada e a **procedência** de 2020 fica · ✔ **respondida a ressalva do §10.2**: o `ResourceTemplate` existe no `server` 2.3.1, e os dois templates de recurso aparecem no `resources/templates/list` |
| 3b.7 | **FEITA**, mais o `confirmar: true` do §10.1, que eu não tinha: o hash prova que o plano é o revisado, a confirmação prova que **alguém quis criar** — um modelo que encadeia `planejar` → `aplicar` sozinho tem o hash, e não tem a intenção de quem pediu | ✔ o teste de segredo varre **toda coluna de toda tabela** procurando a **forma** de um token, não a substring `pk_` (que casaria com a impressão digital, guardada de propósito) · ✔ um segundo teste sobe o servidor em processo filho com token de verdade e afirma que nada com a forma de token sai em `stderr`, **nem em nível `debug`** |
| 3b.8 | **FEITA, e rodada.** Atrás de `CLICKUP_INTEGRACAO=1`, só no space `90177957205`, apagando o que cria | ✔ um `sprint` de verdade criado com as 8 escritas, o contrato dos **dois endpoints não documentados** reconferido, e a árvore do space confirmando que **nada ficou para trás** · ✔ **e ela pegou o defeito que nenhum cliente falso pegaria**: o ClickUp responde `{checklist:{id}}`, não `{id}`, e a execução real criava o checklist e pulava os dois itens dele **em silêncio**, terminando "concluída" com 6 escritas em vez de 8 |
| **3b.9** | **FEITA, e não estava no plano.** Nasceu do primeiro uso real: um agente pediu os posts do Instagram num host de verdade, e rodou **treze shells `sleep`** — todos em segundo plano, todos voltando na hora, com a duração escalando de 100 s para 600 s porque "a espera não bastava", e nove tarefas órfãs para matar no fim. **A causa não era o modelo: eu dei progresso e nenhuma forma de esperar.** Agora `aplicar` e `status_execucao` aceitam `aguardar_segundos`, e a espera acontece **dentro da chamada** (**▲13**) | ✔ 12 testes, com `dormir` injetável para a corrida prazo × trabalho ser determinística · ✔ a espera **acorda na promessa** do segundo plano, então o prazo é teto e não latência — um `sprint` volta em milissegundos com `terminou: true` · ✔ cancelar a conversa **aborta** a espera, pelo `AbortSignal` de `ctx.mcpReq.signal` · ✔ e o conserto que o mesmo uso real revelou: a **rajada do balde estava acima do teto** — 85 + 21 = 106 numa janela de 60 s, e o 429 chegou **exatamente na centésima escrita**. A capacidade passou a ser `min(ritmo/4, teto − ritmo)` = 15, que é a "reserva de ~15 para leitura" do §8.7 finalmente coincidindo com a conta |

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
| ~~Nomes do CSV sem resolução limpa (fase 1.5)~~ | **eliminado em 23/10/2026** | Medido contra os 73 membros reais: **20 de 20 resolvem sozinhos**, zero ambíguos. O `rotulo` (▲1) continua necessário por outro motivo — `Emily` e `Emily Lima` são dois rótulos da mesma pessoa |
| App não renderiza (issue #165) | média | §3.5: nada do núcleo é afetado, fase 4 espera. **Não** construir HTTP+SPA para contornar |
| Par de versões `ext-apps` × `server`/`core` incompatível no `pnpm install` | média | Cair para `ext-apps@1.7.5` + `@modelcontextprotocol/sdk ^1.24.0` (§9.2 já prevê). Decidir no install, não antes |
| Fase 3b maior que o previsto | média | ▲4 já a cortou pela metade. Dentro dela, a ordem é 3b.1→3b.5 (retomada) **antes** de 3b.6–3b.8 |
| `resource templates` (`clickup-mcp://templates/{slug}`) não suportado na versão instalada | média | §10.2 já marca como a conferir. Toda leitura tem ferramenta equivalente, então o custo é zero |
| **Cadastro de equipe num repo pessoal** (B1a): quem não for convidado como colaborador não tem grade nenhuma, e o convite é um a um | **alta** — é certeza, não risco: acontece no dia em que a segunda pessoa usar o produto | Convidar as quatro pessoas com escrita antes da fase 1 terminar. Se virar atrito, transferir o repo para a `LOGOS-Editora` — é uma operação do GitHub e **não** muda nada do código |
| **Binário pré-compilado que não roda nesta máquina** (NixOS sem `nix-ld`) | **confirmada** no `biome`, na fase 0 | Preferir ferramenta estática ou pura-JS. Já resolvido com `oxfmt`; o próximo candidato a morder é algum binário de build da fase 4 — o `vite` é puro JS, então o risco é baixo |
| ~~Teto de 100 req/min diferente do suposto (§14, questão 2)~~ | **confirmado em 23/10/2026** | `x-ratelimit-limit: 100` na resposta real. O balde continua lendo o número de uma env e os headers continuam sendo autoridade, mas a estimativa de §8.1 está sobre terreno firme |

---

## 11. O que este plano **não** cobre, de propósito

A fase 5 do §13 inteira (`kind: container`, rotinas, `.mcpb`, chaveiro, `exportar_procedencia`,
proxy stdio↔HTTP, template nativo) — cada item com gatilho próprio, e nenhum presente hoje. E as
questões 6 e 7 do §14 (o dashboard Python ler o arquivo daqui, e o corte da escrita do Python), que
são trabalho **no outro repo** e não acontecem por estarem escritas aqui.
