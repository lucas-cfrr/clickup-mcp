# `clickup-mcp` — escopo e plano

28/10/2026 · **um documento só.** Era escopo (`docs/ESCOPO-V3.md`) e plano (`PLANO-IMPLEMENTACAO.md`)
em arquivos separados, mais três escopos superados (`ESCOPO.md` de 22/10, `ESCOPO-V2.md` de 23/10 e o
`novo_escopo.md` original) — cinco documentos, dos quais dois vivos e **contradizendo-se de página em
página**: o §11 dizia que ler estado de tarefa era "nem por discussão" enquanto o ▲14 do plano
autorizava a leitura e desenhava uma fase inteira para ela. Os cinco estão no histórico do git; aqui
ficou um, e as contradições foram resolvidas **no lugar onde a afirmação está**, não numa página ao
lado.

MCP local (stdio) para interagir com o ClickUp a partir de **templates YAML versionados** e de um
cadastro de **selo** (a tabela de tarefas × executores), com **o token do ClickUp da pessoa** para
agir, **SQLite local** para cache e registro de execução, **MCP Apps** para a grade do selo e o
acompanhamento da execução, e as convenções do `barca-db` no que ainda se aplica.

## Como ler, e como citar

**Parte I é o que o produto é.** **Parte II é em que ordem, com qual critério de pronto por tarefa, e
o que bloqueia o quê.** As duas numerações convivem num arquivo, então a citação tem forma:

| Forma | Aponta para | Exemplo |
|---|---|---|
| `§N` / `§N.M` | **Parte I**, o escopo | `§3.4` é a regra de ouro do texto como contrato |
| `§PN` / `§PN.M` | **Parte II**, o plano | `§P9` é o caminho crítico; `§P8b.1` são as armadilhas de contagem da 4b |
| `▲N` | uma emenda ou acréscimo ao escopo, todos em **§P2** (o ▲15 mora em §P8, colado na fase que o cumpre) | `▲14` autoriza a leitura de estado de tarefa |
| `0.7`, `3a.1`, `4b.2` | uma **tarefa**, na fase correspondente da Parte II | `4b.2` é a varredura paginada |

É a numeração que o código já cita — há ~110 referências a `§` e a `▲` em comentários de `src/`,
`tests/` e `scripts/`, e foi por isso que ela não foi renumerada ao fundir. Quem move uma seção move
as referências com ela.

**Uma colisão herdada, que vale saber antes de procurar:** 52 comentários em `src/` citam "**▲1**"
querendo dizer *o ambiente é resolvido na borda e passado como `Ambiente`* — isso vem de um
`docs/DIVIDA-TECNICA.md` que **nunca existiu neste repo** (era do `barca-db`, e o que nele era
trabalho virou issue). O `▲1` **deste** documento é outra coisa: a paridade de responsável não pode
ser comparação literal. As duas afirmações continuam valendo; o número é que está sobrecarregado.
A regra do ambiente na borda tem guarda própria — `check:core`, duas regras — e é lá que ela é
executável.

## O estado, em 30/10/2026

**Fase 0 encerrada em 26/10/2026, por decisão**, com o código completo (44 testes verdes, CI verde,
as quatro guardas reprovando violação plantada). **F2 e F3 do §3.1 ficaram abertos de propósito** — o
F2 (teste de dez minutos) só adia a fase 4, e o F3 é decisão de repo, não código. A fase 0 rendeu
três achados: **▲6**, **▲7** e **▲8**.

**Fases 1, 2, 3a e 3b FECHADAS em 26/10/2026.** **379 testes** (376 + 3 atrás da flag de integração),
seis guardas, **vinte ferramentas** (hoje **vinte e três**, com as duas da fase 4d) e **três recursos**. Marcos: a **paridade com os 21 golden files**
(fase 2), o **custo conferido contra um simulador de chamadas** (3a), **matar no meio de um
`posts-instagram` e retomar sem duplicar** (3b.5) e a **integração real** criando e apagando (3b.8).

**E a 3b.9, que não estava no plano:** o primeiro uso real do produto, por um agente num host de
verdade, rendeu dois defeitos que nenhuma inspeção pegaria — a **rajada do balde acima do teto** e a
**falta de uma forma de esperar**, que fez o agente rodar treze `sleep` em shell. Os dois estão
consertados e virados em teste, e o segundo rendeu o **▲13**.

As fases renderam os **▲9** a **▲13**. A **fase 4** (as dashes) **começou em 27/10/2026** pela
**4.1**, o andaime — `vite` de arquivo único, o recurso `ui://`, a ponte do iframe e a guarda que lê o
HTML construído (§8.1, e o **▲15** que ela achou no caminho). Ela **estava destravada**: o
**F2 foi feito em 27/10/2026** e o resultado está no `README` com as versões — o exemplo oficial em
stdio **renderizou no Claude Desktop**, e interativo. O cenário da issue `claude-ai-mcp#165` não se
aplica.

**E nasceu uma fase 4b**, de pedido de produto e não de achado de código: as **dashes de status** —
vencidas, a vencer, total, e os dois gráficos por pessoa. Ela **emenda o §11 do escopo**, que punha
estado do ClickUp fora "nem por discussão", e por isso tem o **▲14** inteiro dedicado ao porquê e à
medição que a sustenta. Estava depois da fase 4 de propósito: reaproveita o andaime da 4.1 e não
mistura emenda de escopo com `vite`.

**A fase 4b FECHOU em 28/10/2026**, as cinco tarefas: os quatro `space_padrao` no cadastro por delta
(e um quinto delta para escrevê-los), a varredura paginada de `/team/{id}/task` com o tipo do status
filtrado na origem, a ferramenta `consultar_status`, a dash `status` com os dois gráficos em SVG
desenhado à mão, e a guarda de orçamento. **28 testes**, e uma armadilha de contagem nova no §P8b.3 —
a manchete da tela não pode sair do cubo por pessoa. Da fase 4 restam as views **4.3, 4.4, 4.5** e o
teste de §3.4 da **4.6**.

**E uma fase 4c, de pedido de produto, fechada em 29/10/2026:** a **tarefa sem template** —
`planejar_avulso`, que cria mãe + filhas numa lista que **já existe**, com datas ditas em prosa
(`nesta quinta`, `14/11`) e responsáveis vindos da grade do selo. Ela **emenda o §15**, e o **▲17** é
o porquê; a decisão que a torna barata é **template efêmero**, que entra no caminho de escrita que já
existia em vez de abrir um segundo. Nasceu uma **ferramenta nova**, o terceiro tipo de
destino (`list:<id>`) e a **primeira migração de schema do repo** — com o aplicador de alterações, que
não existia e sem o qual coluna nova nunca alcançaria banco já aberto, e a **dash `avulso`** — a
tarefa esquematizada em iframe, pedida depois do fim a fim e feita no mesmo dia (4c.9). **73 testes** — 66 em cinco
arquivos novos, mais o par de fusos no `tests/fuso.test.ts` e seis do aplicador de alterações no
`tests/schema.test.ts` —, e o **fim a fim real** no workspace: duas execuções avulsas a **1
requisição cada**, que é o destino `list:<id>` provado contra a API e não contra o cliente falso
(§P8e.4). É também a fase
em que a frase "`aplicar` é a única ferramenta que escreve" deixou de ser verdade, e a descrição dela
passou a dizer "uma das **duas**" — com o mesmo contrato das duas: `confirmar` obrigatório e
`plan_hash` exigido para criar. O "atalho de uma chamada" que a issue desenhava foi **desfeito** no
mesmo dia, por decisão, e o ▲17 registra o porquê: num host quem monta os argumentos é o modelo, e
criação na primeira chamada é criação que ninguém viu.

**E uma fase 4d, de pedido de produto, fechada em 30/10/2026:** **cobrar tarefa vencida** —
`planejar_cobranca` e `cobrar`, que comentam `@nome, essa tarefa já foi concluída?` nas vencidas
**com responsável** de um recorte. Ela **emenda o §11 outra vez**, e o **▲18** é o porquê: a 4b
autorizou **ler** estado de tarefa, e esta é a primeira coisa do produto que **age sobre o que leu**.
O risco dela não é técnico — é um `POST` por tarefa —, é social: não há desfazer, e por isso a prévia
é o padrão, o teto é **uma cobrança por tarefa para sempre**, e `max_cobrancas` **recusa** em vez de
cortar. Nasceram **duas ferramentas** (hoje **vinte e três**) e a tabela `cobrancas`, append-only e
**sem migração** — tabela nova alcança banco que já existe sozinha, e essa correção ao desenho da
issue tirou trabalho. O corpo do comentário foi **medido antes do código** (issue #23): a menção de
verdade existe por um campo **não documentado**, e a única das cinco variantes que devolve o id da
pessoa é a `advanced`. **45 testes**, nenhuma dependência nova, nenhum golden tocado. O que falta é o
**ensaio real** — publicar dois comentários no space de testes e conferir que a pessoa mencionada
recebeu a notificação (§P8f.3): é o ponto que a medição de 29/10 não conseguiu responder, porque
mencionou a própria pessoa do token.

**E uma P8c, também de pedido de produto, fechada em 28/10/2026:** o **local padrão de criação** por
selo × template, que é o que faz `planejar` e `aplicar` dispensarem o argumento `destino`. Ela fecha
um buraco que o §8.10 e a descrição de `definir_space_do_selo` já prometiam desde a 4b.1 sem
implementar. Nasceu o **sexto delta** — e com ele a **vigésima primeira ferramenta**. **21 testes.**

**Revisado em 23/10/2026:** o **B1 foi decidido por inteiro** — repo privado
`lucas-cfrr/clickup-mcp`, **repo único**, e o `master` com **checks obrigatórios no PR sem travar
push direto** (B1c). A tarefa 0.1 está **feita**; §1 e §3 registram o que as escolhas implicam.
Dos três bloqueios originais restam **B2** (token) e **B3** (o teste de dez minutos).

---

# Parte I — O escopo: o que o produto é

23/10/2026, revisado em 27 e 28/10 pelas emendas do §P2. **A alteração que gerou este escopo:** o
produto é um **MCP local**. Com isso, autenticação deixa de ser assunto (a única credencial é o
**token do ClickUp da própria pessoa**), o **dashboard para serviços externos sai de escopo** e as
**"dashes" dentro do Claude ficam** — porque há suporte oficial, e ele foi **conferido** (§3, com as
fontes e as datas).

**Respondido em 23/10/2026, na primeira revisão:** o produto é usado no **Claude Code e no Claude
Desktop, além de outras IAs** — o que torna a independência de host uma restrição de primeira classe,
não um bônus (§3.6); e a grade do selo fica em **YAML versionado em git** (D2 confirmado, §4.1).

---

## 0. A premissa, e o que ela removeu

O desenho anterior — o **v2**, de 23/10/2026, substituído no mesmo dia e hoje só no histórico do
git — era **um serviço**: SPA + REST + MCP por Streamable HTTP, login (local agora, Google
depois), sessão em cookie, chaves `cuk_`, cofre de token cifrado, deploy em `clickup.barca.cc`,
backup para o R2 e uma REST pública de leitura para consumidor externo. A premissa nova derruba a
metade de infraestrutura disso e **preserva o núcleo inteiro**:

| Mudança | Consequência |
|---|---|
| **É um MCP local** (stdio, o host liga o processo) | Sai Express, SPA, cookie, JWT, CSRF, Caddy, deploy, workflow, `/api/*`, `/v1/*`, `/mcp` e todo o §2 do v2. A superfície passa a ser **uma só**: ferramentas e recursos MCP. §2 |
| **Autenticação não importa**: a credencial é o token do ClickUp da pessoa | Saem `AuthProvider`, provider `local` com `scrypt`, provider `google` com OIDC, `usuarios_locais`, `credenciais_locais`, `credencial_eventos`, papéis `user`/`admin`/`super`, chaves `cuk_` e OAuth 2.1 na porta do MCP. Sai também o **cofre cifrado**: cifrar com a chave ao lado do arquivo cifrado, na mesma máquina, é teatro — §2.3 |
| **Dashboard para serviço externo sai** e vai para outro projeto | Saem `/v1/*`, `ETag`/cursor, rate limit por chave, views curadas, export para o R2 e a trava de "e-mail como escopo". O que **fica** é a chave de junção (os ids do ClickUp no registro de execução), que o outro projeto consome lendo o arquivo — §11 |
| **As "dashes" no Claude ficam** — e o suporte existe | **MCP Apps** (extensão oficial `io.modelcontextprotocol/ui`, spec de 26/01/2026) renderiza HTML interativo dentro da conversa, **inclusive a partir de servidor local stdio no Claude Desktop**, que é a documentação oficial da Anthropic. **Não** renderiza no Claude Code (terminal). Isso tem consequência de desenho, não só de entrega: §3 |
| Um processo por pessoa, na máquina dela | "Quem agiu" colapsa para uma pessoa. A auditoria deixa de ser prestação de contas entre pessoas e passa a ser **registro de execução** (retomada, idempotência, procedência) — §6. E o cadastro do selo, que no v2 morava num banco compartilhado, perde o lugar compartilhado: §4 resolve com **YAML em git** |

O que **continua valendo, sem mudança**: o porte 1:1 da lógica pura do `cucli` (`placeholders`,
`assignments`, `build_plan`) e o teste de paridade por golden file (§12); o comportamento do cliente
HTTP (retry, 429 até o `X-RateLimit-Reset`, paginação, `Authorization` **sem** `Bearer`); o teto de
**100 req/min por token** como restrição de primeira classe, com custo impresso no plano, execução
assíncrona e retomada (§8); os guardrails `plan_hash` + `dry_run` (§7; a allowlist de destino foi retirada em 11/11/2026); a
avaliação de id × nome do selo, com resolução no cadastro (§4.2); a precedência de variáveis em
cinco camadas, com a origem declarada no plano (§5.2); e aposentar a escrita do Python para não ter
duas fontes da verdade.

---

## 1. Decisões

| # | Pergunta | Decisão |
|---|---|---|
| **D1** | Qual a forma do produto? | **Um processo stdio**, ligado pelo host (Claude Desktop, Claude Code), um arquivo SQLite no diretório de config do usuário, nenhuma porta de rede escutando. §2 |
| **D2** | Onde mora o cadastro de selo, agora que não há servidor compartilhado? | **Confirmado em 23/10/2026: YAML versionado em git** (`selos/selos.yaml`), ao lado dos templates, com o SQLite guardando **só** o que é local e mutável: cache de membros, registro de execução e estado do balde. Autoria e histórico do cadastro passam a ser do git — revisáveis **antes** de valerem, o que a trilha em banco nunca deu. §4.1 |
| **D3** | De onde vem o token do ClickUp? | **`CLICKUP_TOKEN` no `env` do host**, ou `~/.config/clickup-mcp/token` com modo `600` — nessa ordem de precedência. **Nunca** por ferramenta MCP (o token digitado numa conversa vira contexto do modelo e transcript). **Sem cofre cifrado**, com o motivo escrito. §2.3 |
| **D4** | No selo, guardar o **id** do ClickUp ou o **nome**? | **Os dois, com o id como autoridade e o nome como rótulo**, e a resolução acontecendo **no cadastro**, nunca na hora de criar a lista. Mantido do v2. §4.2 |
| **D5** | "Variáveis por selo" vem do selo ou do template? | **Dos dois, com uma cadeia de precedência única**, e o plano **diz de onde cada valor veio**. Mantido do v2. §5.2 |
| **D6** | O que sobra da auditoria? | **Registro de execução** (`execucoes`, `execucao_itens`, `chamadas`), append-only, com impressão digital do token e os ids devolvidos pelo ClickUp. É o que serve retomada, idempotência e procedência. A trilha derivada com `audit_ator()` em modo `exige` **sai**: ela existe para atribuir ação entre várias pessoas, e aqui há uma. §6 |
| **D7** | Onde mora o código? | **Repo próprio em `/home/lucas/clickup_mcp`**, TypeScript, **um pacote só** (não `api/` + `frontend/`): não há frontend, há **apps** de MCP empacotadas em HTML de arquivo único. §9 |
| **D8** | Escopo da v1 | `kind: list` só. Folder, space e rotinas ficam para depois (§15), com o desenho do v1 preservado. |
| **D9** | ~~Como a autenticação é desenhada?~~ | **Não se aplica.** Não há identidade para estabelecer: quem roda o processo é quem está logado na máquina, e a única credencial é o token do ClickUp. §2.3 |
| **D10** | Expor dado para dashboard, IA e serviço externo? | **Para a IA, pelo próprio MCP** (ferramentas e `resources`, sempre agregados). **Para serviço externo, não daqui** — vai para o outro projeto, que lê o arquivo SQLite (ou um snapshot `VACUUM INTO`) e faz a junção pelos ids. §11 |
| **D11** | As "dashes" no Claude, como? | **MCP Apps**, com quatro views (grade do selo, revisão do plano, progresso da execução, conferência). Regra inviolável: **o app é enfeite, o texto é o contrato** — toda ferramenta responde completa sem UI, porque o Claude Code (e parte dos outros hosts) não renderiza app nenhum. §3.4 |
| **D13** | Para quais hosts? | **Claude Code e Claude Desktop, mais outras IAs** (Cursor, VS Code Copilot, Codex/ChatGPT desktop, Goose…). Consequência: **nada do produto pode depender de recurso opcional do host** — app, `resources` e notificação de progresso são degradáveis, e o teto de resposta é o do host **mais restrito**. §3.6 |
| **D12** | Distribuição | `node dist/server.js --stdio` com trecho de config pronto para `claude_desktop_config.json` e para `.mcp.json` do Claude Code. Empacotar como `.mcpb` (instalação em um clique no Desktop) é melhoria de depois, não da v1. §9.4 |

---

## 2. Forma do produto: um processo stdio

```
clickup_mcp/
  src/
    core/        o núcleo: plano, selos, templates, cliente ClickUp, balde, validação.
                 Sem I/O de protocolo, sem console.*, sem process.exit — com guarda.
    mcp/         server.ts (stdio), tools/, resources/, apps/ (os recursos ui://)
    apps/        o HTML/TS de cada MCP App, empacotado em arquivo único (§3.2)
    lib/         db.ts, config.ts, logger.ts (stderr!), fingerprint.ts
  selos/         selos.yaml           — o cadastro, em git (D2)
  templates/     os 5 YAML de hoje    — em git
  schema/        schema.sql + alteracoes/AAAA-MM-DD-*.sql
  scripts/       as guardas de §9.3
  docs/          os três escopos, o CLAUDE.md do repo, docs/copias.md
```

Um processo, um arquivo SQLite (`~/.local/share/clickup-mcp/dados.db`), **uma** superfície. A
fronteira que continua importando é a mesma: **a ferramenta MCP e o app chamam a mesma
`applyTemplate()`** do `core/`, e o `core/` não conhece o protocolo. Isso não é topologia de
pacote, é **teste** — exatamente como no `cucli`, cuja suíte falha se `cucli/core` usar `print`,
`argparse` ou `sys.exit`.

### 2.1 O que desaparece, e por que vale escrever a lista

Porque metade do esforço do v2 era isto, e some de uma vez: servidor HTTP, CORS, SPA React, router,
cookie `httpOnly`, `SameSite`, CSRF, JWT, `jsonwebtoken`, `express-rate-limit`, código opaco de 60 s,
`state`/`nonce`, JWKS, client do Google, `scrypt`, trava por IP, senha provisória, papéis e
`is_super`, chaves `cuk_` com escopo, OAuth 2.1, Caddy, DNS, workflow de deploy, "uma réplica
sempre", backup para o R2 por cron, `/api/health` e as duas REST.

O que some **não volta por outra porta**: não há "servidor local escutando em `localhost`" neste
desenho. Processo stdio não tem porta, então não tem superfície de rede, não tem o problema de
"quem mais nesta máquina alcança isso", e não precisa de autenticação para se defender de ninguém.
É a razão pela qual a premissa nova simplifica tanto.

### 2.2 `stdout` pertence ao protocolo — e isso é a primeira armadilha

Num servidor stdio, **`stdout` é o canal JSON-RPC**. Um `console.log` solto corrompe a conversa com
o host, e o sintoma não é um log a mais: é o servidor caindo sem explicação, ou ferramenta que
"desaparece". Então:

- `pino` escreve em **`stderr`** (ou em arquivo), nunca em `stdout`. O host mostra `stderr` no log
  dele, que é onde se depura.
- A regra do v2 "`core/` não usa `console.*`" sobe de nível: **nenhum arquivo do processo escreve em
  `stdout`**, e há guarda (`scripts/check-sem-stdout.mjs`) + teste que falha se entrar.
- `process.exit` só no caminho de erro fatal de boot, e **antes** de o transporte conectar.

### 2.3 O token: de onde vem, e por que não há cofre

O requisito original ("para fazer ações, o usuário deve informar seu token do ClickUp") continua
valendo, e a forma errada de atender continua sendo a mesma: **ferramenta MCP que recebe o token**.
Um `pk_` digitado numa conversa entra no contexto do modelo, no transcript do cliente e no
histórico de quem copiou e colou; ele vale para o workspace inteiro, não expira, e não há como
saber depois por onde passou.

Então, em ordem de precedência:

1. **`CLICKUP_TOKEN`**, posto no bloco `env` da config do host (§9.4);
2. **`~/.config/clickup-mcp/token`**, arquivo com modo `600` — o boot **recusa** modo mais frouxo;
3. nada: as ferramentas de leitura que não dependem do ClickUp funcionam, e toda escrita recusa com
   a frase que diz onde pôr o token.

**E não há cofre cifrado, de propósito.** No v2 o cofre fazia sentido: um servidor multiusuário
guardando o token de várias pessoas, com a chave em env de um `.env` de VPS. Aqui, cifrar com
`AES-256-GCM` usando chave que mora na mesma máquina, no mesmo perfil de usuário, ao lado do
arquivo cifrado, **não protege contra nada que já não tenha acesso aos dois** — e cobraria
`CLICKUP_TOKEN_KEY`, rotação e `key_version` em troca de uma sensação. O que protege de verdade,
e é o que entra: **modo `600`**, nenhuma cópia em banco, nenhuma linha de log com o valor, e a
**impressão digital** (`pk_…` + 12 hex de `sha256`) como a única forma do token aparecer em
qualquer lugar — `meu_acesso` responde ela, nunca o valor.

> **A fronteira, dita em voz alta:** num MCP local, a segurança do token **é** a segurança da
> máquina. Qualquer processo rodando como o mesmo usuário lê o arquivo — e lê também o
> `claude_desktop_config.json`, que é por que a opção 2 é preferível à 1 para uso contínuo: arquivo
> de config é o que acaba em captura de tela, em repositório e em sincronização de nuvem. Guardar no
> chaveiro do sistema (`secret-tool`/libsecret, `security` no macOS) é melhoria possível e está em
> §15, não na v1.

Dois testes guardam isso, e são baratos: nenhuma linha do registro (`execucoes`, `execucao_itens`,
`chamadas`) nem do log contendo a substring `pk_`; e `meu_acesso` devolvendo impressão digital com o
valor ausente do objeto de resposta inteiro.

### 2.4 Ciclo de vida: o host liga e mata o processo

É a diferença operacional que mais muda o desenho em relação ao v2, e ela tem nome: **não há
daemon**. O processo nasce quando o host conecta e **morre quando o host fecha** — fechar o Claude
Desktop no meio de um `aplicar` de 10 minutos mata a execução na requisição 400.

Consequências, todas já previstas no v2 por outro motivo e agora **obrigatórias**:

- `aplicar` devolve `execucao_id` **na hora** e segue em segundo plano **dentro do processo**
  (§8.4) — não porque a resposta demoraria, mas porque o host tem tempo de espera e o modelo precisa
  poder perguntar o status;
- **`retomar_execucao` deixa de ser rede de segurança e passa a ser caminho normal** (§8.5): o
  registro com `node_id` por nó é o que permite continuar sem duplicar;
- nada de estado em memória que precise sobreviver: o SQLite é a verdade, inclusive para o balde.

---

## 3. As "dashes": MCP Apps — verificado (e em mais de um host)

**Sim, há suporte, e é extensão oficial do protocolo.** O pedido ("o que pode ser mantido são os
dashes no claude, visto que tem suporte — verifique essa informação") foi conferido nas fontes de
hoje, 23/10/2026, e o resultado tem uma ressalva que muda desenho:

### 3.1 O que é suportado, e onde

| Fato | Fonte |
|---|---|
| **MCP Apps é extensão oficial** (`io.modelcontextprotocol/ui`), spec de **26/01/2026**: uma ferramenta declara `_meta.ui.resourceUri` apontando para um recurso `ui://`, o host busca o HTML por `resources/read` e renderiza **em iframe sandbox dentro da conversa**, com JSON-RPC sobre `postMessage` nos dois sentidos | `modelcontextprotocol.io/extensions/apps/overview` |
| **Claude e Claude Desktop estão na lista de hosts com suporte** (com VS Code Copilot, M365 Copilot, Goose, Postman, MCPJam, Archestra) | idem + `extensions/client-matrix` |
| **Servidor local stdio renderiza app no Claude Desktop** — a doc oficial da Anthropic manda adicionar servidores de exemplo ao `claude_desktop_config.json` rodando `npx … --stdio`, e diz: "Claude asks for permission to display the app. Click **Allow**… and the MCP App renders inline in the conversation" | `claude.com/docs/connectors/building/mcp-apps/getting-started` |
| **`ui.domain` não existe para servidor local stdio**: "local connectors have no URL to hash, so `ui.domain` isn't available for them. Remove the field" | `claude.com/docs/connectors/building/mcp-apps/troubleshooting` |
| **Limite de payload**: resultado de ferramenta acima de **~150 mil caracteres** no claude.ai/Desktop vai para o sandbox de código e o app **não hidrata**. No **Claude Code** o limite é outro: **25 mil tokens** por padrão (`MAX_MCP_OUTPUT_TOKENS`) | idem |
| **Claude Code (terminal) não renderiza app**: a doc dele cobre `tools`, `resources` e `prompts`, e nada de `ui://`. O pedido de renderizar app de servidor local no Claude Code foi aberto em 22/08/2026 e **fechado como inativo em 16/10/2026**, sem implementação | `code.claude.com/docs/en/mcp`; `anthropics/claude-code#88881` |
| **A extensão é negociada**: o host só usa a extensão se **cliente e servidor** declararem suporte no campo `extensions` das capacidades. Há relato confirmado de app que não renderizava por o servidor **não** declarar `capabilities.extensions["io.modelcontextprotocol/ui"]` | `extensions/overview` (negociação); `anthropics/claude-ai-mcp#165` |

**A ressalva honesta:** a issue `claude-ai-mcp#165` ("MCP Apps UI never renders in Claude Desktop —
iframe handshake not initiated") está **aberta** desde 10/04/2026, com reproduções em stdio, HTTP e
Streamable HTTP, e com parte dos casos explicada por falta da declaração de capacidade e parte não.
A doc oficial diz que funciona e o caminho local é o documentado; a issue diz que falha para gente
que parece estar certa. Isso não muda a decisão — muda a **ordem**: §3.5.

### 3.2 A mecânica obrigatória (o que não é opcional)

- **Declarar a extensão** nas capacidades do servidor, incondicionalmente —
  `io.modelcontextprotocol/ui`. É a causa-raiz já confirmada de app invisível.
- **`registerAppTool`** com `_meta: { ui: { resourceUri: 'ui://selo-grade/app.html' } }` e
  **`registerAppResource`** servindo o HTML com o `RESOURCE_MIME_TYPE` da extensão
  (`text/html;profile=mcp-app`).
- **HTML de arquivo único.** O iframe nasce com **CSP deny-by-default**: script, CSS e fonte
  externos não carregam sem `_meta.ui.csp`. Então `vite` + `vite-plugin-singlefile`, tudo embutido,
  **zero origem externa** — o que também é a postura certa para um produto interno.
- **Handler registrado ANTES do `app.connect()`**, e altura não-zero: as duas causas mais comuns de
  "a chamada aparece e o app não". **Esta linha dizia o contrário até 27/10/2026, e estava errada** —
  o porquê, com a citação da doc do pacote, está no **▲15** (§P8); e `apps/comum/ponte.ts` recebe o
  handler como argumento de `conectar()`, para que a ordem não dependa de quem escreve a view.
- **Sem `ui.domain`** (não existe para stdio) e portanto **sem origem estável** — então **o app não
  faz `fetch` para nada**: todo dado entra por `ontoolresult` e por `app.callServerTool()`, que o
  host encaminha pela conexão MCP já aberta. Isso é restrição e alívio ao mesmo tempo: não há API
  nossa para o app chamar, porque não há servidor HTTP (§2.1).
- **Payload enxuto**, por causa dos dois limites de §3.1: a primeira resposta leva **agregado e
  primeira página**; detalhe é `callServerTool` sob demanda. É a mesma economia de §8, aplicada a
  contexto em vez de requisição.

### 3.3 As views deste produto

| App | Substitui, do v2 | O que faz |
|---|---|---|
| **`selo_grade`** | a tela da grade | A tabela tarefas × executores de um selo, editável: adicionar/remover linha, atribuir/desatribuir pessoa a partir do cache de membros. Cada edição é um `callServerTool` de **delta** (§4.4), que grava no `selos.yaml` |
| **`plano`** | a tela de revisão | O plano inteiro: árvore do que vai ser criado, datas legíveis, responsáveis por nome, **qual linha do selo casou com qual tarefa**, origem de cada variável, e o **custo em requisições com a estimativa de tempo**. Com o botão que chama `aplicar` passando o `plan_hash` — que é `confirmar: true` virando gesto em vez de argumento |
| **`execucao`** | o *poll* de 2 s | Progresso contado em **requisições** (47/129), erros, estimativa de término e posição na fila. Atualiza por `callServerTool('status_execucao')`, que lê o SQLite local e **não gasta ficha do ClickUp** |
| **`conferencia`** (menor) | — | O relatório de deriva de §4.3: ids que desapareceram, nomes que mudaram, linhas vazias — em tabela, com ação de corrigir por linha |
| **`avulso`** (fase 4c) | — | A tarefa avulsa esquematizada: a mãe com as subtarefas, o vencimento de cada — com a marca de **derivado** quando a mãe herda o da última filha —, qual linha do selo casou com qual tarefa, as que ficaram sem responsável, e o botão de dois toques que cria com o `plan_hash` da tela. É view **própria**, e não a do `plano`: a saída do avulso não tem template, variáveis nem statuses (▲17) |
| **`status`** (fase 4b) | — | O que está vencido, o que vence nesta semana e quantas estão **em aberto** nos spaces de selo, com dois gráficos por pessoa em SVG desenhado à mão. **Emenda o §11** (▲14), e é a única view em que **nenhum** controle gasta requisição: os quatro recortes vêm pré-calculados e o filtro é local |

### 3.4 A regra de ouro: o app é enfeite, o texto é o contrato

**Toda ferramenta que tem app responde completa sem app.** O motivo é concreto e não é hipótese: o
Claude Code não renderiza app nenhum (§3.1), e no Desktop o usuário pode negar a permissão de
exibição. Se a resposta de `planejar` for "veja o painel", quem está no terminal recebeu nada.

Então o `content` de texto e o `structuredContent` carregam a resposta **inteira** — e o app é uma
segunda leitura do mesmo dado, não a única. Guarda: **teste que, para cada ferramenta com
`_meta.ui`, afirma que o texto sozinho contém os campos essenciais** (para `planejar`: custo,
estimativa, hash, contagem de tarefas, lista de responsáveis por tarefa). É a diferença entre uma
feature que degrada e uma que quebra.

### 3.5 O risco conhecido, e o teste de dez minutos que o resolve

Antes de escrever uma linha de app, na **fase 0**: subir um dos exemplos oficiais em stdio no Claude
Desktop e ver se renderiza.

```json
{ "mcpServers": { "map": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-map", "--stdio"] } } }
```

- **Renderizou** → o caminho está aberto; os apps de §3.3 entram na fase 4 como planejado.
- **Não renderizou** (o cenário da issue #165) → **nada do núcleo é afetado**: as mesmas ferramentas
  continuam respondendo em texto, que é o contrato (§3.4), e a dash fica esperando o host. O que
  **não** se faz nesse caso é construir um servidor HTTP e uma SPA para contornar: isso é voltar ao
  v2, que a premissa nova acabou de descartar.

É nessa ordem de propósito: o experimento custa dez minutos e informa uma fase inteira.

### 3.6 Mais de um host, e o que isso obriga (D13)

O uso é **Claude Code + Claude Desktop + outras IAs**. Como é stdio, "outras IAs" custa quase nada
de trabalho — e cobra **disciplina**, porque o que varia entre hosts não é o transporte, é o
**conjunto de recursos opcionais** que cada um implementa:

| O que varia | Regra que o escopo adota |
|---|---|
| **App renderiza?** Claude Desktop sim; VS Code Copilot, M365 Copilot, Goose, Postman, MCPJam, Archestra e ChatGPT constam na matriz oficial; **Claude Code não** | §3.4: o texto é o contrato, o app é segunda leitura. Nenhum critério de pronto depende de app |
| **Teto de resposta.** Claude Code: **25 mil tokens** (`MAX_MCP_OUTPUT_TOKENS`); claude.ai/Desktop: ~150 mil caracteres antes do app deixar de hidratar; os outros, desconhecido | **Orçar pelo mais restrito**: toda resposta de lista cabe em poucos milhares de tokens, com agregado + cursor (§10.2). É a mesma economia de §8, aplicada a contexto |
| **`resources` são lidos?** Vários clientes só usam `tools` | `resources` é **bônus**, nunca o único caminho: todo dado exposto em `clickup-mcp://…` tem ferramenta equivalente |
| **Notificação de progresso** | Já era assim (§8.4): o caminho que sempre funciona é `status_execucao` |
| **Metadado de UI por host** | `registerAppTool`/`registerAppResource` geram o metadado de cada host, e `App.connect()` sem transporte detecta o host — é a razão de usar os helpers do `ext-apps` em vez de montar o `_meta` à mão. E **nada de `ui.domain`**, que é específico do Claude e inexistente em stdio (§3.2) |
| **Host que não fala stdio** — ChatGPT **web** não alcança servidor local (precisa do Secure MCP Tunnel); o **desktop do ChatGPT, o Codex CLI e a extensão de IDE falam stdio** | Fora da v1, e o conserto não é escrever servidor HTTP: é um **proxy stdio↔HTTP de prateleira** (`mcp-remote`/`mcp-proxy`) ou, se virar recorrente, um `--http` em `127.0.0.1`. §15 |

E uma consequência que não é técnica: **o nome e a descrição de cada ferramenta são lidos por
modelos que não são o Claude**. A exceção de idioma de §9.3 (nome de ferramenta é prosa) deixa de ser
estilo e passa a ser interface — descrição vaga em `aplicar` custa escrita errada num host que não
tem o nosso contexto.

---

## 4. Selo

> "Uma tabela com tarefas e executores em cada selo. Deve ser possível adicionar/remover tarefas a
> pessoas atribuídas a esses selos."

Hoje isso é o `equipes.csv`: 7 linhas de **tarefa** (`Copy`, `Web`, `Design`, `Edicao`, `Postagem`,
`Roteiro`) × 5 colunas de **selo**, cada célula com zero ou mais pessoas por nome. O mecanismo é o
do `assignments.py`: a tarefa cujo nome **contém** o nome da linha recebe as pessoas da célula.

### 4.1 D2: o cadastro vira YAML em git, não tabela em banco

O v2 punha a grade em três tabelas SQLite porque havia **um servidor** — um banco, uma tela, uma
trilha com autor. Num MCP local isso se quebra de um jeito que não tem conserto dentro do banco: o
arquivo fica **na máquina de uma pessoa**. A grade do selo é dado de **equipe**; se ela mora no
SQLite do laptop de alguém, as outras quatro pessoas não têm cadastro nenhum.

Então o cadastro vai para onde dado de equipe já mora neste time: **git**, ao lado dos templates
que já são YAML em git.

```yaml
# selos/selos.yaml — a grade de tarefas × executores. Editável à mão ou pelos deltas de §4.4.
logos:
  nome: Logos
  space_padrao: '90177957205'
  vars: {canal: '@logos'}
  grade:
    Copy:     [{id: 123456, nome: Gabriela Leal}]
    Design:   [{id: 234567, nome: Kevin Souza}, {id: 345678, nome: Ana Clara}]
    Edicao:   []            # linha sem ninguém FICA, com célula vazia (§4.3)
    Postagem: [{id: 123456, nome: Gabriela Leal}]
```

| O que se ganha | O que se perde, e o que cobre |
|---|---|
| **Compartilhamento**: `git pull` e todos têm a mesma grade | — |
| **Autoria e histórico**: `git log`/`git blame` dizem quem mudou o quê, quando e **com qual justificativa** — e a mudança é revisável **antes** de valer. A trilha em banco só conta depois | A trilha não vale como prova forte (commit é auto-afirmado), mas no v2 a identidade local também era auto-afirmada, e lá isso estava escrito |
| **Diff legível**: tirar o Kevin do Copy do Logos é uma linha num diff | Nada |
| **Zero schema**: somem `selos`, `selo_roles`, `selo_assignees`, os índices parciais, o `removed_at` e os gatilhos | O `removed_at` ("sair da célula é data, nunca `DELETE`") era para não perder histórico — o git guarda o histórico inteiro, inclusive o que foi apagado |
| **Conflito é merge, não `409`** | Duas pessoas editando o mesmo selo resolvem no git, com o conflito visível. No v2 era `version` + `409`, que é pior: um dos dois perde o trabalho sem ver o do outro |

O arquivo é **validado por `zod` ao carregar**, com mensagem em pt-BR dizendo arquivo, selo e campo —
YAML inválido não pode virar erro no meio de um plano. O `equipes.csv` entra **uma vez**, por
importação (`importar_equipes_csv`), e depois sai do caminho.

> **Decidido em 23/10/2026: é o YAML em git.** Fica registrado o que a escolha implica em operação,
> porque é a parte que não está no código: a grade só é a mesma para todos **depois do `git pull`**,
> então selo editado e não commitado é divergência silenciosa. Duas defesas baratas, as duas na
> fase 1: os deltas de §4.4 **commitam** a mudança (mensagem gerada, do tipo
> `selo(logos): + Kevin em Design`), e `conferir_selos` **avisa quando o `selos.yaml` está sujo ou
> atrás do remoto** — é a mesma seção de saída da deriva de id, pela mesma razão (problema de
> cadastro aparece antes de virar problema de criação).
>
> Se um dia a preferência mudar, o desenho em banco do v2 §3.1 continua pronto e correto, e o
> `core/` não muda: ele lê a grade por uma interface (`lerSelo(slug)`), não por SQL.

### 4.2 A avaliação pedida: id, nome, ou os dois

**Os dois, com o id como autoridade — e, o que importa mais, com a resolução acontecendo no
cadastro, não na criação da lista.** O eixo que decide não é "id ou nome": é **quando** se busca.

Hoje o `resolve_users` roda no caminho de criação: lê `GET /team`, compara nomes (igualdade exata
sem acento primeiro; senão, palavras em ordem no `username`/`email`) e falha com a lista completa de
problemas antes de escrever. É um bom algoritmo em lugar errado, por três motivos concretos:

1. **A falha chega no pior momento.** "`'Ana': ambíguo (Ana Paula, Ana Clara)`" é problema de
   *cadastro*, e aparece depois de alguém pedir a estrutura do mês.
2. **Quebra a garantia do `plan_hash`.** Se os responsáveis são resolvidos por nome no planejar e no
   aplicar, alguém que entrou no workspace entre os dois muda o resultado: o que foi aplicado não é
   o que foi revisado, sem erro em lugar nenhum.
3. **É rede no caminho de escrita**, disputando o balde com a criação das tarefas.

E guardar **só o id** custa o oposto: `123456` não diz a ninguém quem é, a mensagem de erro vira
"usuário 123456 não existe", e o nome **no instante da ação** se perde quando a pessoa sai.

Daí: no cadastro, `atribuir_pessoa` resolve contra o cache de membros e grava **id + nome**; o
algoritmo de nome do `assignments.py` é portado 1:1 e serve dois usos (importar o CSV, e atribuir
por nome numa conversa — ali a ambiguidade falha na hora, que é o lugar certo); e **no aplicar não
há busca**: o plano usa os ids guardados, determinístico e sem rede.

### 4.3 A deriva, que é o preço de guardar id

Pessoa sai do workspace e a célula aponta para um id morto — sem tratamento, isso vira erro na
criação da tarefa ou, pior, atribuição silenciosamente ignorada pela API. Duas coisas, as duas
**antes** de escrever:

- **`conferir_selos`** reconfere todo id guardado contra os membros de hoje e devolve três listas:
  ids que desapareceram, nomes que mudaram (`nome` diferente do `username` atual) e linhas vazias.
  Roda sob demanda e no primeiro uso do dia. É a view `conferencia` de §3.3.
- **`planejar` recusa** quando alguém do selo não está mais entre os membros, com a lista completa e
  o nome que a pessoa tinha — na validação inteira, antes da primeira escrita.

O cache é a única tabela de cadastro que fica no SQLite, porque é cache: `clickup_members`
(`clickup_user_id` PK, `username`, `email`, `team_id`, `seen_at`, `missing_since`). Quem sai **não é
apagado** — ganha `missing_since`, que é o que permite dizer "o id 123456 era Kevin, visto por
último em 02/10" em vez de "id desconhecido".

Três regras herdadas que continuam valendo: **linha sem ninguém fica com célula vazia, não
desaparece** (senão "sem responsável" acontece por acidente); selo é achado **sem diferenciar acento
e maiúscula**; e nome de linha com menos de 3 caracteres é **recusado** — o casamento é por
"contém", e uma linha chamada `A` atribuiria aquelas pessoas a todas as tarefas do template.

> **O casamento por "contém" é uma armadilha que o plano precisa mostrar.** `Copy` casa com `Copy`,
> `Copywriting` e `Copy Combo`; `Design` casa com `Design` e `Redesign`. É o comportamento de hoje e
> não vai mudar (os 5 templates dependem dele). O que entra é visibilidade: o plano lista, por
> tarefa, **qual linha casou e quais pessoas entraram** — no texto e na view `plano`. Casamento
> indesejado passa a ser visível na revisão em vez de aparecer na notificação de alguém.

### 4.4 Editar: delta, nunca o objeto inteiro

As ferramentas são pequenas e cirúrgicas: `adicionar_tarefa_ao_selo`, `remover_tarefa_do_selo`,
`atribuir_pessoa`, `desatribuir_pessoa`. O motivo é o mesmo do v2 e não mudou com o YAML: um modelo
que recebe "atualizar selo" com o objeto inteiro reenvia o que ele *acha* que havia, e a linha que
ele não conhecia some sem erro nenhum. Delta não tem esse modo de falha.

A escrita usa a **Document API do `yaml`**, não `stringify` de objeto: o arquivo tem comentário de
uso e pode ganhar âncora, e reserializar perde os dois. A cada escrita, o arquivo é **relido e
validado** antes de ser salvo (nunca salvar a partir do objeto em memória de uma leitura antiga), e
o `selos.yaml` é reaberto a cada leitura, porque quem edita à mão ou por `git pull` tem de ser visto
sem reiniciar o processo.

Cada delta termina em **um commit**, com mensagem gerada (`selo(logos): + Kevin em Design`) — é o
que faz o `git log` valer como trilha (§4.1) e o que evita a divergência de arquivo sujo. Se o
repositório estiver com o `selos.yaml` já modificado à mão, o delta **recusa** e pede para commitar
ou descartar: misturar edição manual com edição de ferramenta num commit só é como a mensagem deixa
de dizer a verdade. `push` é do humano, não da ferramenta.

O app `selo_grade` (§3.3) chama exatamente esses deltas — a grade clicável não é uma segunda
implementação, é a mesma ferramenta com outra fachada.

---

## 5. Templates

### 5.1 Os 5 de hoje continuam valendo sem edição

`sprint`, `box-do-mes`, `conteudo-do-mes`, `posts-instagram`, `videos-youtube`. Arquivo com `list:`
no topo e sem `kind:` **é** `kind: list`. Isso é critério de pronto da fase 2 (§13): os 5 templates
× os 5 selos têm de produzir plano **idêntico** ao `--dry-run` do `cucli`.

Ficam onde já estão: **arquivos YAML em git**, em `templates/`. O v2 os trazia para dentro do banco
com `template_versions` append-only porque o servidor precisava editá-los pela tela; aqui não há
tela, e versionar arquivo é o que o git faz melhor que uma tabela. Some `templates`,
`template_versions` e a rota de edição; entra `validar_template`, que é a mesma validação que o
salvar do v2 fazia (`buildPlan` com `"exemplo"` em cada variável, menos `dia`/`n`, para que uso fora
de `repeat` continue dando erro) — agora disponível como ferramenta **e** rodando no CI sobre os 5
arquivos, o que é mais forte: template inválido não chega nem a ser commitado.

As âncoras (`&lp`/`*lp`, `&estatico`/`*estatico` em `box-do-mes` e `conteudo-do-mes`) e o comentário
de uso da primeira linha continuam intactos por consequência: ninguém reserializa o arquivo.

### 5.2 `vars` tipadas e a cadeia de precedência

```yaml
vars:
  selo:   {type: selo,   required: true}        # a ferramenta oferece a lista de selos válidos
  start:  {type: date,   default: today}
  numero: {type: string, required: true}
  canal:  {type: string, from_selo: true}
selos: [realpolitik, logos, timeless, psicologia, teste]   # ou '*'
```

Uma ordem só, da mais forte para a mais fraca:

```
1. argumento da chamada        planejar(vars: {canal: '@logos'})
2. por_selo do template        por_selo: {logos: {canal: '@logos'}}
3. vars do selo                selos.yaml -> logos.vars.canal
4. default do template         vars: {canal: {default: '@barca'}}
5. required: true e nada acima -> ERRO (nunca string vazia)
```

A regra que faz isso não virar mistério: **o plano mostra, para cada variável, o valor e a origem**
(`{canal: {valor: '@logos', origem: 'selo:logos'}}`). O modo de falha de precedência não é o erro — é
o valor plausível vindo da camada errada, e ele só é pego se estiver escrito na revisão.

`assign_by_selo: true` substitui `assign_by_team`, e `assign_by_team` continua sendo **lido** por
compatibilidade (aponta para o selo da variável `team`; o `file:` é ignorado com aviso no plano) — é
o que permite usar os 5 templates de hoje sem editar. `kind: container` e `from_native` ficam para
depois (§15).

---

## 6. Banco e registro

O requisito original pedia "sqlite, mas uma auditoria mais completa: quem tomou ações, quando". Com
um MCP local, **"quem" é sempre a mesma pessoa** — então vale dizer com precisão o que a auditoria
passa a ser, em vez de manter a maquinaria do v2 apontada para uma pergunta que não existe mais.

**O que sai:** a trilha derivada do `parking` (`lib/trilha.ts` gerando cinco gatilhos por tabela),
`audit_ator()` em modo `exige`, o `AsyncLocalStorage` de autoria, `audit_log`, e as duas tabelas de
credencial. Tudo isso existe para **atribuir ação entre várias pessoas num banco compartilhado**.
Mantê-las aqui custaria as cópias, as guardas de boot e a armadilha de §5.3 do v2 — para registrar,
em todas as linhas, o nome da única pessoa que roda o processo.

**O que fica, e é o que serve para algo:**

```sql
-- Uma linha por planejar/aplicar.
CREATE TABLE execucoes (
  id            INTEGER PRIMARY KEY,
  template      TEXT NOT NULL,            -- slug + sha256 do YAML no instante (procedência real)
  template_sha  TEXT NOT NULL,
  selo          TEXT NOT NULL,
  vars          TEXT NOT NULL,            -- json: valor E origem de cada variável (§5.2)
  plan_hash     TEXT NOT NULL,
  destino       TEXT NOT NULL,            -- space/folder resolvido
  dry_run       INTEGER NOT NULL CHECK (dry_run IN (0,1)),
  token_fp      TEXT NOT NULL,            -- impressão digital, nunca o token (§2.3)
  host          TEXT,                     -- 'claude-desktop' | 'claude-code' | outro, do initialize
  so_usuario    TEXT,                     -- quem rodava o processo, para o caso de várias máquinas
  status        TEXT NOT NULL CHECK (status IN ('planejada','aplicando','concluida','parcial','falhou')),
  requisicoes   INTEGER NOT NULL DEFAULT 0,
  criada_em     TEXT NOT NULL, terminada_em TEXT
) STRICT;

-- Uma linha por chamada de ESCRITA ao ClickUp. É o que torna retomada e limpeza possíveis.
CREATE TABLE execucao_itens (
  id          INTEGER PRIMARY KEY,
  execucao_id INTEGER NOT NULL REFERENCES execucoes(id),
  seq         INTEGER NOT NULL,
  node_id     TEXT NOT NULL,              -- 'list/task[12]/sub[2]' — estável, é a chave da retomada
  verbo       TEXT NOT NULL, caminho TEXT NOT NULL, corpo_resumo TEXT,
  http        INTEGER, clickup_id TEXT,   -- o id devolvido: a chave de junção de §11
  duracao_ms  INTEGER, erro TEXT,
  estado      TEXT NOT NULL CHECK (estado IN ('ok','erro','incerto')),  -- §8.8
  at          TEXT NOT NULL
) STRICT;

-- Uma linha por invocação de ferramenta. Barato, e é o histórico de uso.
CREATE TABLE chamadas (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL, ferramenta TEXT NOT NULL,
  duracao_ms INTEGER NOT NULL, ok INTEGER NOT NULL CHECK (ok IN (0,1)), erro TEXT
) STRICT;
```

Mais `clickup_members` (§4.3) e `balde` (uma linha com o estado do limite por token, §8.7) — porque
o processo morre e renasce, e o balde não pode nascer cheio depois de uma execução que gastou 90
requisições no minuto anterior.

As três tabelas de registro são **append-only** por gatilhos escritos à mão (`sem_delete` nas três;
`sem_update` em `execucao_itens` e `chamadas`), com a **única** exceção declarada no schema com o
motivo: a retenção de `chamadas` em 90 dias. **`execucoes` é o caso especial, e o ▲7 (§P2) explica
por quê**: ela tem `status`, `requisicoes` e `terminada_em`, que **progridem** — com `sem_update` a
execução assíncrona de §8.4 seria impossível. O que o schema faz é um `UPDATE` **restrito**: só essas
três colunas; qualquer outra aborta com frase, porque é o que a procedência afirma. Isso não é imutabilidade por papel — um `DROP TRIGGER`
desfaz — mas impede reescrever o registro **por acidente**, que é o que realmente acontece.

As regras de forma do `parking` ficam todas, porque cada uma existe por um motivo e nenhuma depende
de haver servidor: `STRICT` em toda tabela (sem isso `INTEGER` aceita `'banana'`); data e hora em
`TEXT` com `CHECK ... GLOB`; booleano em `INTEGER` com `CHECK (x IN (0,1))`; toda validação
produzindo 0 ou 1, porque `CHECK` **passa** quando a expressão dá `NULL`. Pragmas na abertura: `WAL`,
`foreign_keys = ON` (não é default e não persiste no arquivo), `busy_timeout`, `synchronous = FULL`.
`BEGIN IMMEDIATE` nas transações. Schema aplicado pelo próprio processo no boot; mudança posterior em
`schema/alteracoes/AAAA-MM-DD-descricao.sql` (prefixo de **data**, não `NNN_`).

**Backup, dimensionado para o que o arquivo passou a ser.** Cadastro e templates estão em git, então
perder o arquivo custa o registro de execução, não a configuração do produto — o que é uma melhora
grande em relação ao v2, onde o disco da VPS era a única cópia de tudo. Fica: `VACUUM INTO` (não
`cp`: com WAL, o `.db` sozinho está incompleto) para um arquivo datado em
`~/.local/share/clickup-mcp/backups/`, disparado pela ferramenta `manutencao` e no primeiro boot do
dia, com retenção de 30 dias. Cron e R2 **saem** — não há VPS.

---

## 7. Guardrails

Em ordem de importância, e todos em código, não em parágrafo de documentação:

1. **O token nunca entra no contexto do modelo.** Não existe ferramenta que o receba ou devolva
   (§2.3). `meu_acesso` responde impressão digital. O log nunca recebe o objeto de token, e dois
   testes procuram `pk_` no registro e no log.
2. **~~Allowlist de destino de escrita~~ — retirada em 11/11/2026.** Era `CLICKUP_WRITE_SCOPE`, com
   padrão só no space de testes. Hoje qualquer `space:`/`folder:`/`list:` de forma válida é aceito;
   a env, se ainda estiver no host, só gera aviso em `stderr`. O freio é `plan_hash` + `confirmar`.
3. **`plan_hash` obrigatório, amarrado ao token.** `aplicar` só aceita hash devolvido por
   `planejar`, recalcula o plano e exige hash igual; o hash entra na `execucoes`. Amarrar à
   impressão digital do token fecha o caso de o token ter trocado entre revisar e aplicar — com
   token diferente, os dois planos podem nem ver o mesmo workspace.
4. **`dry_run: true` por padrão**, com `confirmar: true` separado. Dois campos de propósito: um diz
   "não é simulação", o outro diz "eu quis isso". No app `plano`, o segundo é o botão.
5. **Balde persistido**, a ~85/min sustentados contra o teto de 100 (§8.7), com os cabeçalhos
   `X-RateLimit-*` como autoridade acima da nossa contagem — o mesmo token é usado pela CLI e pelo
   dashboard. Sem ficha, a chamada **espera** em vez de falhar.
6. **Validação inteira antes da primeira escrita**: selo existe e está íntegro (§4.3), todo `use:`
   resolve, toda variável obrigatória tem valor, todo responsável tem id vivo. É o comportamento do
   `resolve_users` de hoje — falhar com a lista completa de problemas, não com o primeiro.
7. **Erro esperado é frase em pt-BR**, não stack trace (o `CucliError`, portado).
8. **Nada escreve em `stdout`** (§2.2). É guardrail de protocolo, e tem guarda própria.

---

## 8. A restrição que dita a execução: 100 req/min por token

**A API do ClickUp aceita 100 requisições por minuto por token.** É **o recurso mais escasso do
produto**, e decide quanto tempo uma criação leva, como ela é mostrada e o que acontece quando falha
no meio. Nem CPU, nem latência, nem SQLite chegam perto de importar tanto. Nada aqui mudou com o MCP
local — o que mudou é que agora **cada pessoa roda o próprio processo com o próprio token**, então o
orçamento é naturalmente por pessoa (§8.9).

### 8.1 O que isso custa nos templates reais

> **Os números desta tabela supõem um mês de 31 dias com 5 quintas-feiras**, que é o pior caso e não
> o caso comum — em nov/2026 o `posts-instagram` dá 125 requisições, não 129. O **▲6** (§P2) tem a
> conta mês a mês, e o critério que ele impõe: a guarda compara o custo com o que o cliente falso
> recebeu, nunca com número escrito à mão.

A API v2 cria **uma tarefa por requisição** — não há criação em lote:

| Template | Requisições | Conta |
|---|---|---|
| `sprint` | **8** | 1 lista + 3 tarefas + 1 subtarefa + 1 checklist + 2 itens |
| `conteudo-do-mes` | **13** | 1 lista + 3 tarefas + 9 subtarefas |
| `box-do-mes` | **21** | 1 lista + 20 tarefas (3 níveis, com as âncoras repetindo LP e ADs) |
| `videos-youtube` | **~28** | 1 lista + 5 tarefas + 20 subtarefas + 1 conferência de campo + 1 campo |
| `posts-instagram` | **~129** | 1 lista + 1 `PUT` de status + 2 campos + **31 tarefas + 93 subtarefas** |

| Pedido realista | Requisições | Tempo mínimo (a 85/min efetivo) |
|---|---|---|
| Um mês de um selo (posts + vídeos + conteúdo) | ~170 | **~2 min** |
| O mesmo para os 5 selos, por uma pessoa só | ~850 | **~10 min** |
| O mesmo para os 5 selos, 5 pessoas, 5 máquinas | ~850 | **~2 min** (§8.9) |

A conta é reprodutível: tarefas do plano + 1 por lista + 1 se houver `statuses` + 1 por campo criado
+ 1 por conferência de campo herdado.

### 8.2 O plano diz o custo

```
custo: { requisicoes: 129, estimativa: '1m31s', teto_por_minuto: 85,
         observacao: 'o mesmo token é usado pela CLI e pelo dashboard; pode levar mais' }
```

Isso transforma a espera de **opaca em prevista** — e é também o número com que se decide o óbvio:
aplicar um selo agora e os outros quatro depois, em vez de disparar 850 requisições sem saber. No
app `plano` esse bloco é a linha de cima; no texto, é o primeiro campo.

### 8.3 Concorrência não compra throughput acima do teto

Subtarefa só existe depois do `id` do pai, então a criação é **nível a nível**, com `Promise.all` por
nível e um semáforo. **Acima de ~3 requisições em voo isso não acrescenta nada**, porque o teto é
por minuto, não por conexão. Concorrência passa a ser `min(trabalhadores, fichas disponíveis)`, e o
número de trabalhadores deixa de ser o botão que alguém gira esperando melhora.

### 8.4 `aplicar` não bloqueia

**`aplicar` devolve na hora um `execucao_id`** e segue em segundo plano dentro do processo:
`status_execucao(execucao_id)` responde `47/129 requisições, 2 erros, ~1min restante`. O protocolo
tem notificação de progresso e usá-la quando o host suportar é bom — mas o desenho **não depende**
dela: o caminho que sempre funciona é a ferramenta de status, e é dela que o app `execucao` vive. A
barra conta **requisições**, não tarefas, porque é a unidade que corresponde ao tempo real.

### 8.5 Retomada, que num MCP local é caminho normal

Fechar o host mata o processo (§2.4). Some-se a isso 429 em sequência, token revogado, máquina
suspensa — e o ClickUp não tem transação para desfazer. Cada nó do plano recebe um **`node_id`
estável** (`list/task[12]/sub[2]`), gravado no item junto com o `clickup_id` devolvido. Com isso,
`retomar_execucao` replaneja, confere o que já tem `clickup_id` para aquele `node_id` e **pula** —
continua de onde parou, sem duplicar. É também o que torna a limpeza manual possível quando a
retomada não é desejada.

### 8.6 Uma execução ativa por vez

Duas execuções do mesmo token dividem o mesmo teto: as duas ficam lentas e nenhuma estimativa vale.
Então **uma execução ativa**, com a seguinte na fila e dizendo o que está esperando ("atrás de uma
execução de ~2min"). No v2 isso era trava por token num banco compartilhado; aqui é a mesma linha de
trava no SQLite — que continua necessária, porque duas janelas do host (ou o Desktop e o Claude Code
ao mesmo tempo) são **dois processos com o mesmo token e o mesmo arquivo**.

### 8.7 O balde é estimativa; os cabeçalhos são a verdade

O balde roda a ~85/min sustentados (reserva de ~15 para leitura, para que um `aplicar` longo não
deixe a conversa sem resposta) e **sem ficha a chamada espera em vez de falhar** — regra herdada do
`cota.py`. Mas o balde **não sabe de tudo**: o mesmo `pk_` é usado pela CLI do `cucli` e pela
sincronização do dashboard (165–183 s de varredura). Então toda resposta é lida:
`X-RateLimit-Remaining` **rebaixa** o balde quando vem menor que a nossa conta, e o `429` espera até
o `X-RateLimit-Reset`, clampado entre 1 e 60 s. A autoridade é o servidor. **O estado do balde é
persistido** (§6), porque o processo morre e renasce e o minuto não.

### 8.8 Repetir uma criação não é de graça — nem seguro

`GET` e `PUT` repetem (até 3 vezes, em erro de rede e 5xx). **`POST` de criação que falha por tempo
ou 5xx marca o item como `incerto`**, e a retomada reconcilia com **uma** leitura da lista antes de
decidir criar. Uma requisição a mais no caso incerto, em troca de nunca duplicar.

### 8.9 Token por pessoa multiplica o orçamento — agora por construção

O teto é **por token**. No v2 isso era consequência de uma decisão de auditoria; aqui é a forma do
produto: cada pessoa roda a própria cópia com o próprio token, então cinco pessoas aplicando cinco
selos terminam em ~2 min o que uma levaria ~10. O que **não** se ganha: duas pessoas não aceleram
**uma** execução.

### 8.10 Gastar menos, em vez de esperar melhor

| Economia | Quanto vale |
|---|---|
| Membros em cache (§4.3), não um `GET /team` por plano | 1 requisição por execução, e tira a resolução do caminho de escrita |
| Status num `PUT /list/{id}` com `override_statuses` | 1 em vez de 1 por status — endpoint não documentado que o `cucli` já usa |
| Reusar campo herdado por nome normalizado (`_ensure_fields`) | evita duplicado, e economiza 1 por campo já existente |
| Destino vindo do cadastro do selo, sem varrer a árvore (§P8c) | a `arvore` é para o humano decidir, não para o plano descobrir |
| Não reler o que o plano já sabe | o plano é resolvido **antes**, sem rede (§4.2) |

**O experimento que pode valer muito, e precisa ser medido antes de ser adotado:** o ClickUp cria
uma lista inteira a partir de **template nativo** em **uma** requisição
(`POST /folder/{id}/list_template/{template_id}`). Para `posts-instagram` seria 129 → 1 + ajustes. A
dúvida são os ajustes: as 124 tarefas nasceriam sem as datas por dia e sem os responsáveis, e
corrigi-las é um `PUT` por tarefa — o que devolveria o custo inteiro. **Medir** num mês real antes de
decidir; o YAML continua a fonte da verdade e a v1 não depende disso.

---

## 9. Repo, stack e distribuição

### 9.1 Um pacote, não dois

`/home/lucas/clickup_mcp`, repo próprio, TypeScript, **um `package.json`**. O v2 tinha dois (`api/` +
`frontend/`) porque havia SPA; aqui o "frontend" são os HTML de arquivo único das apps (§3.2), que o
`vite` constrói como artefato de build do mesmo pacote. O layout está em §2.

O que o monorepo do `barca-db` dava e aqui continua sendo trabalho declarado encolheu junto com o
escopo:

| O que vinha do monorepo | O que entra aqui | Tamanho |
|---|---|---|
| Sessão, papéis, SSO, cópias do `parking` | **nada** — não há sessão nem identidade (§2.1) | zero |
| `@barca/backend-shared` | `src/lib/`: `logger` (em **stderr**), `loadEnv`, `gracefulShutdown` | pequeno; `autoria` e `metrics` não se aplicam |
| `@barca/design-tokens` | tokens próprios `--cu-*` dentro de cada app, embutidos | pequeno |
| Deploy, Caddy, `.env` da VPS, secrets, backup para R2 | **nada** — a distribuição é um comando na config do host (§9.4) | zero |
| `fast-gates`, fronteiras de import, `master-protection` | `scripts/` + CI próprio + branch protection | §9.3 |
| Migration, papel de banco, `db-access.json` | **nada**: o dado é SQLite local | zero |

**O risco do repo próprio continua sendo a deriva silenciosa** de arquivo copiado. Mitigação barata:
cabeçalho `origem: barca-db packages/… @ 23/10/2026` em cada cópia, e `docs/copias.md` listando-as.
Com o v3 a lista caiu de ~10 arquivos para 3, o que torna o risco quase nulo.

### 9.2 Stack (conferida em 23/10/2026, não chutada)

| Item | Versão | De onde |
|---|---|---|
| Node | `>=22.22.0` | `engines` da raiz do `barca-db` (e `>=20` é o mínimo da SDK nova) |
| pnpm | `11.7.0` | `packageManager` da raiz do `barca-db` |
| TypeScript | `^7.0.2` | 32 dos 33 `package.json` do `barca-db` |
| **MCP (servidor)** | **`@modelcontextprotocol/server` `2.3.1`** (+ `@modelcontextprotocol/core` `2.3.1`) | npm, 23/10/2026 |
| **MCP Apps** | **`@modelcontextprotocol/ext-apps` `2.0.3`** — peers: `@modelcontextprotocol/{core,client,server} ^2.0.0`, `zod ^4.2.0` | npm, 23/10/2026 |
| Banco | `node:sqlite` (`DatabaseSync`) — **módulo embutido, zero dependência** | `parking/api/src/db.ts` |
| Validação | `zod ~4.3.6` | `parking`, `slack-bot` — e satisfaz o peer da SDK nova |
| Log | `pino ^10.3.1` + `pino-pretty ^13.1.3`, **para `stderr`** | `parking`, com a ressalva de §2.2 |
| Teste | `vitest ^4.1.11` | `parking` |
| Lint / formato | `oxlint` / `biome` | `.oxlintrc.json`, `biome.json` do `barca-db` |
| Build das apps | `vite ^8.1.0` + `vite-plugin-singlefile` | doc oficial de MCP Apps (CSP deny-by-default, §3.2) |
| YAML | `yaml` (npm) — **não** `js-yaml`: tem Document API e preserva comentário e âncora | §4.4, §5.1 |
| HTTP | `fetch` nativo, um único ponto de acesso (`src/core/clickup/client.ts`) | regra do `cucli` |

> **A troca de linha da SDK é decisão, e tem alternativa.** O `slack-bot` do `barca-db` usa
> `@modelcontextprotocol/sdk ^1.29.0` (hoje em `1.32.1`), e **o `ext-apps` 2.x não aceita essa
> linha**: ele pede os pacotes partidos `core`/`client`/`server` 2.x. Há como ficar na linha antiga —
> `ext-apps@1.7.5` tem peer `@modelcontextprotocol/sdk ^1.24.0`. **Recomendado: a linha 2.x**, porque
> este repo é novo, não compartilha código com o `slack-bot` e a 2.x é a linha em que a extensão
> evolui. O par exato de versões se reconfere **no `pnpm install`**, não neste parágrafo.
>
> Nenhum `axios`, nenhum ORM, nenhum Express, nenhuma biblioteca de IdP. Dependência nova passa pelo
> ritual de §9.3.

### 9.3 As restrições do `barca-db` que ainda se aplicam, com a guarda de cada uma

Restrição sem guarda é parágrafo, e parágrafo é como a regra morre:

| Restrição | Guarda neste repo |
|---|---|
| **Nada escreve em `stdout`** (§2.2) — é esta a regra mais importante aqui | `scripts/check-sem-stdout.mjs` (nenhum `console.log`/`process.stdout.write` fora de `src/mcp/transport`) + teste que roda o servidor e falha se `stdout` receber byte que não seja JSON-RPC |
| **Fronteira do núcleo** | `scripts/check-core-puro.mjs` + teste: `src/core/` não importa a SDK do MCP, não usa `console.*`/`process.exit` e não importa de `src/mcp/` |
| **Não há `DELETE`**: desativar ou carimbar data | Gatilho `<t>_sem_delete` nas tabelas de registro. Exceção única: retenção de `chamadas`, declarada no `schema.sql` com o motivo (§6) |
| **Migration com prefixo de data, não `NNN_`** | `scripts/check-migration-numbering.mjs`, copiado |
| **Arquivo copiado de outro repo tem procedência** | `scripts/check-copias.mjs`: casa a tabela de `docs/copias.md` com o cabeçalho `origem: … @ data` dentro do arquivo, nas duas direções. O risco é a deriva silenciosa — cópia que conserta um bug na origem e continua errada aqui |
| **Dependência nova tem justificativa** (incidente de supply-chain de 20/08/2026) | `scripts/check-dependencias.mjs`: todo pacote do `package.json` tem linha em `docs/dependencias.md` com motivo, alternativa descartada e data, e toda linha nomeia pacote que existe — nas duas direções. Mais lockfile commitado e `--frozen-lockfile` no CI |
| **Segredo nunca em arquivo rastreado** | `scripts/check-sem-segredo.mjs`: reprova `pk_…` em qualquer arquivo versionado, inclusive nos trechos de config do `README` |
| **Teste nunca toca dado de produção** | Caminho do banco nos testes é arquivo temporário por teste, e o bootstrap **recusa** caminho fora de `tmp`. Aqui é mais fácil que no v2: não há host remoto a confundir |
| **Template inválido não chega ao git** | O CI roda `validar_template` sobre `templates/*.yaml` e o `zod` sobre `selos/selos.yaml` (§5.1) |
| **Prosa em pt-BR; identificador em pt-BR, exceto quando o nome vem de fora** (revisto em 27/10/2026, ver `docs/idioma.md`) | `scripts/check-idioma.mjs` na prosa: conta palavra funcional inglesa por bloco de comentário. No identificador continua sendo revisão — e a regra passou a ser a que o código já cumpria em 256 de 256 casos |
| **Checks obrigatórios para mergear** | Branch protection no `master`: `typecheck`, `lint`, `test`, `check:core`, `check:stdout`, `check:templates` |
| **Contexto de agente no repo** | `CLAUDE.md` próprio: "quando ler este arquivo", o que **não** se deduz do código, e as armadilhas (`stdout`, CSP das apps, casamento por "contém"). Entrega da fase 0 |

**A regra de idioma, como ela ficou em 27/10/2026.** A versão anterior pedia identificador em
inglês. Medido contra o repo, o código fazia outra coisa — e fazia de forma consistente: dos 256
identificadores exportados de `src/`, **251 são pt-BR**, e os cinco em inglês têm todos o mesmo
motivo, que é o nome vir de fora. `buildPlan`, `toMs` e `render` carregam o nome da função portada
do `cucli` (`build_plan`, `_to_ms`, `render`), e é isso que deixa a paridade rastreável até o
Python; `planHash` é o campo `plan_hash` do contrato da ferramenta; `logger` é o idioma do `pino`.
Cumprir a regra antiga custaria renomear 251 identificadores e, no caminho, apagar justamente essa
rastreabilidade. Então a regra passou a ser a que o código cumpre:

> **Prosa em pt-BR. Identificador em pt-BR, exceto quando o nome vem de fora** — função portada
> (para a paridade ser rastreável), campo do contrato MCP ou da API do ClickUp (`space_id` não vira
> `id_do_espaco`), e idioma da biblioteca.

A pergunta que decide é verificável de fora: *este nome vem de fora?* A exceção herdada do
`slack-bot` continua valendo e aqui vale dobrado: **nome e descrição de ferramenta MCP são prosa**,
em pt-BR, porque é o que o modelo lê para decidir — `aplicarPlano()` em TS, `aplicar_template` como
ferramenta.

### 9.4 Distribuição: como isso chega na máquina de alguém

`pnpm build` gera `dist/server.js` e os HTML das apps. Depois, um trecho de config por host — e os
dois vão no `README`, porque é a primeira coisa que alguém precisa:

```json
// Claude Desktop — Settings > Developer > Edit Config (claude_desktop_config.json)
{ "mcpServers": { "clickup": {
    "command": "node",
    "args": ["/home/lucas/clickup_mcp/dist/server.js", "--stdio"],
    "env": { "CLICKUP_WRITE_SCOPE": "space:90177957205" } } } }
```

```bash
# Claude Code — no repo onde o trabalho acontece
claude mcp add clickup -- node /home/lucas/clickup_mcp/dist/server.js --stdio
```

E os outros hosts, com os formatos conferidos em 23/10/2026 (a forma é sempre a mesma —
`command` + `args` + `env`; o que muda é o arquivo e a chave):

| Host | Onde | Chave |
|---|---|---|
| **Cursor** | `~/.cursor/mcp.json` (global) ou `.cursor/mcp.json` (projeto) | `mcpServers`, com `type: "stdio"`; aceita interpolação (`${env:…}`, `${userHome}`) |
| **VS Code / Copilot** | `.mcp.json` na raiz do workspace, ou `~/.copilot/mcp-config.json` (o `.vscode/mcp.json` ficou **depreciado**) | `mcpServers` no formato portável; **`servers` no formato próprio do VS Code** — não copiar de um para o outro sem conferir |
| **ChatGPT desktop / Codex CLI / extensão de IDE** | config compartilhada do próprio app, escolhendo **STDIO** e informando o comando | — |
| **ChatGPT web** | não alcança servidor local: exige **Secure MCP Tunnel** | fora da v1 (§3.6, §15) |

O token **não** vai nesses trechos (§2.3): vai no arquivo `600`. No Desktop, o menu
**Developer > Reload MCP Configuration** aplica mudança de config sem reiniciar, e
**Help > Troubleshooting > Enable Developer Mode** + `Ctrl+Shift+I` abre o inspetor onde se depura o
iframe da app — é com isso que o teste de §3.5 se faz.

Empacotar como **`.mcpb`** (bundle de extensão do Desktop, instalação em um clique com o manifesto
declarando as envs) é melhoria de depois: resolve distribuição para quem não quer `pnpm build`, e
não muda nada do produto. §15.

---

## 10. Superfície: só MCP

**Não há REST, em nenhuma fase.** O v1 dizia "só MCP"; o v2 abriu três portas porque login de
navegador é HTTP; o v3 fecha as três de volta, e agora a frase vale literalmente: a única superfície
é o protocolo.

### 10.1 Ferramentas

| Ferramenta | App? | O que faz |
|---|---|---|
| `meu_acesso` | — | Se há token, qual a impressão digital, qual o destino permitido, qual host está conectado. Nunca o valor do token. |
| `arvore` | — | `team → space → folder → list` com ids, pelo token da pessoa. Cache curto. |
| `membros` | — | Membros do workspace, do cache; `atualizar: true` refaz o `GET /team`. |
| `listar_selos` / `ler_selo` | `selo_grade` | A grade de tarefas × executores, com id **e** nome. |
| `conferir_selos` | `conferencia` | A deriva de §4.3: ids que sumiram, nomes que mudaram, linhas vazias. |
| `adicionar_tarefa_ao_selo` / `remover_tarefa_do_selo` | (pelo app) | Linha da grade. Delta, não objeto (§4.4). Escreve no `selos.yaml`. |
| `atribuir_pessoa` / `desatribuir_pessoa` | (pelo app) | Célula da grade. Por id, ou por nome com falha em ambiguidade. |
| `importar_equipes_csv` | — | A importação única do `equipes.csv` (7 linhas × 5 selos). |
| `listar_templates` / `ler_template` | — | YAML, `vars` com tipo e default, selos permitidos. |
| `validar_template` | — | A validação de §5.1, sobre arquivo ou texto. |
| `planejar` | `plano` | Plano inteiro + `plan_hash` + **custo em requisições e estimativa** (§8.2) + origem de cada variável + qual linha do selo casou com qual tarefa. |
| `aplicar` | (pelo app) | Cria **a partir de um template**. Exige `plan_hash` e `confirmar: true`. Devolve `execucao_id` na hora (§8.4). Uma das **duas** que escrevem no ClickUp. |
| `planejar_avulso` | `avulso` | Mãe + filhas **sem template**, numa lista que já existe (▲17, fase 4c). `confirmar: false` planeja e devolve o `plan_hash`; `confirmar: true` **mais aquele hash** cria — é a outra que escreve, com o mesmo contrato do `aplicar`. Não grava template nenhum em git. |
| `status_execucao` | `execucao` | `47/129 requisições, 2 erros, ~1min restante`, e a posição na fila (§8.6). |
| `retomar_execucao` | — | Continua de onde parou, pulando nó que já tem `clickup_id` (§8.5). Não duplica. |
| `minhas_execucoes` | — | Histórico com status, `plan_hash`, requisições gastas e ids criados. |
| `definir_space_do_selo` | (pelo app) | O `space_padrao` de um selo. O quinto delta (4b.1): é por ele que o mapa selo → space entra no cadastro, em vez de virar constante em código. É também a **queda** do destino padrão (§P8c). |
| `definir_destino_do_template` | (pelo app) | O **local padrão de criação** de um template num selo, `space:<id>` ou `folder:<id>`. O sexto delta (§P8c): é o que faz `planejar` e `aplicar` dispensarem o argumento `destino`. |
| `consultar_status` | `status` | Vencidas, a vencer e o **em aberto** dos spaces de selo, por selo e por pessoa, numa varredura de até 8 requisições. Só leitura; recusa com execução ativa (▲14, 4b.3). |
| `manutencao` | — | `VACUUM INTO` datado, retenção de `chamadas`, e o resumo do arquivo (§6). |

Sem `excluir_*` e sem nada que **apague** no ClickUp, em nenhuma versão deste escopo.

### 10.2 Recursos (`resources`), que é o jeito certo de o modelo ler dado

**Com a ressalva de §3.6: `resources` é bônus, não caminho único** — vários clientes só consomem
`tools`, então todo dado publicado como recurso tem ferramenta equivalente. Não se gasta ferramenta
com "dado que o modelo lê": `clickup-mcp://selos`,
`clickup-mcp://templates/{slug}`, `clickup-mcp://execucoes/2026-11`. São listáveis, cacheáveis pelo
host e não ocupam espaço na lista de ferramentas. (Confirmar o suporte a *resource templates* na
versão que o `pnpm` instalar — §9.2 tem a mesma ressalva.)

E **agregar no servidor, sempre.** Um modelo não precisa de 124 linhas de `execucao_itens`: precisa
de `{execucoes: 5, tarefas: 612, requisicoes: 648, falhas: 0}`. Devolver linha crua gasta contexto,
piora a resposta e, acima dos limites de §3.1, **impede o app de hidratar**. Toda leitura de lista
tem teto e cursor; o agregado é o caminho padrão.

---

## 11. Exposição de dados: o que fica aqui e o que vai para o outro projeto

A premissa nova resolve, por decreto, a parte mais complicada do v2: **o dashboard para serviços
externos não é deste projeto.** O que vale registrar é o **recorte** — porque a parte que fica é
pequena e a ponte entre os dois precisa existir desde o primeiro dia, não depois.

| Dado | Dono | Onde é exposto |
|---|---|---|
| **Cadastro** — a grade do selo, os templates | **git** (§4.1, §5.1) | Qualquer um que clone o repo. Não há API: é arquivo |
| **Procedência e custo** — o que foi criado, de que template (com o `sha` do YAML), para que selo, a que custo, com que ids | aqui, e **só** aqui | Para a IA, pelo MCP (§10.2). Para o outro projeto, pelo **arquivo** (§11.2) |
| **Estado do trabalho** — progresso, atraso, volume por selo | **ClickUp** | **Leitura sob demanda, aqui**, dentro da chamada e com o token de quem abriu a dash — emendado pelo **▲14** e medido (§P2). O que continua fora é sincronização, acervo histórico e qualquer processo de fundo: §11.1 |

### 11.1 Por que estado do ClickUp continua fora — e o que o ▲14 emendou disso

> **Emendado duas vezes, e as duas estão no §P2.** O **▲14** (27/10/2026, por pedido, com medição
> contra a API real) autoriza **leitura sob demanda**: 579 tarefas na janela de um mês dos quatro
> spaces de selo custam **6 requisições**, contra uma rajada de 15 no balde — é a fase 4b. O **▲16**
> (28/10/2026) aposenta a API Python, o que derruba a terceira perna do argumento abaixo. O que
> **continua de pé** é o recorte: tarefas em aberto com data de vencimento, numa janela de um mês
> para trás e um para a frente. Fora disso, este parágrafo vale.

No v2 havia dois impedimentos: não haveria de quem usar o token numa varredura de fundo, e a
sincronização completa (**165–183 s de requisições contínuas** para 11,4 mil tarefas) deixaria
qualquer `aplicar` sem ficha contra o teto de §8. **Num MCP local entra um terceiro, e ele é
decisivo: não há processo.** O servidor só existe enquanto o host está aberto (§2.4) — um sync
noturno precisaria de um daemon, que é exatamente o que este desenho não tem.

~~E o argumento final é o mesmo: **já está feito**, em ~1500 linhas de Python com números conferidos
contra o ClickUp real (11,4 mil tarefas, 27 spaces, cache respondendo em 110–130 ms) e um painel em
pé.~~ **Caiu com o ▲16 em 28/10/2026**: a API Python não será mais usada, e código provado que
ninguém roda não é código provado. Era a perna mais forte deste §11.1 — então o que sustenta o
recorte hoje é a medição do ▲14, não a existência do outro projeto.

### 11.2 A ponte, que é um arquivo e não uma API — hoje sem o outro lado

> **O ▲16 aposentou o consumidor.** O que esta seção desenha continua tecnicamente de pé e a custo
> zero — `dados.db` é legível em `mode=ro`, o `manutencao` já produz snapshot `VACUUM INTO` —, mas
> **não há mais dashboard do outro lado**. É porta destrancada, não trabalho: nada a construir e
> nada a remover.

O `execucao_itens` guarda **o id que o ClickUp devolveu** para cada tarefa criada. Esse id **é a
chave de junção** com o cache do dashboard. Então a pergunta que ninguém responde hoje — *"do que o
template de Posts criou para o Logos em novembro, quanto está feito?"* — passa a ser respondível
**sem uma única requisição nova ao ClickUp**: procedência daqui, estado de lá, junção pelo id.

Como o outro projeto chega ao dado, em ordem de preferência:

1. **Ler o arquivo SQLite em modo somente-leitura** (`file:…dados.db?mode=ro`), ou um snapshot
   `VACUUM INTO` que o `manutencao` já produz (§6). Custo zero, nenhuma superfície nova, e nenhum
   risco de o leitor travar o escritor.
2. **`exportar_procedencia`** — uma ferramenta que escreve CSV/JSONL num caminho dado, para quando o
   consumidor não quiser falar SQLite. Pequena, e só entra quando pedida.
3. ~~REST de leitura com chave e escopo~~ — **não.** Era o desenho do v2 §11.5 e **sai inteiro**:
   não há servidor HTTP, e criar um só para isso recria a metade que a premissa nova removeu.

A direção importa e é a mesma do v2: **o dashboard consome daqui**, não o contrário. Ele já tem o
estado, o cache e a tela; o que falta a ele é saber de onde cada tarefa veio.

### 11.3 A trava que sobrevive, porque é sobre dado pessoal

Das duas travas do v2, uma perde o objeto (não há `audit_log` nem tabela crua para expor) e **uma
fica**: o registro carrega nome de pessoa e impressão digital de token. Então o que sai por export
(`exportar_procedencia`) é **view curada, com lista explícita de colunas** — nunca `SELECT *` —, sem
`token_fp` e sem `so_usuario`. É uma linha de código e evita que "o que foi criado" vire "quem
trabalha em quê" num arquivo que ninguém controla depois de enviado.

---

## 12. Testes

Regime do `cucli`, mantido: **sem rede e sem token**, cliente ClickUp falso que grava as chamadas, e
relógio falso para rate limit. Regime do `parking`, somado: a suíte roda contra o **schema de
verdade** num arquivo temporário — `CHECK`, gatilhos append-only e recusa de `DELETE` exercitados.
Sem `scriptedDb`: um teste que grava e relê é mais forte que um que casa a string do SQL.

| Camada | O que cobre |
|---|---|
| **Paridade (o teste que decide o porte)** | Golden files gerados pelo `--dry-run` do `cucli` sobre os 5 templates × 5 selos × um `--start` fixo. O TS exige plano **idêntico**: mesmas datas em ms, mesma ordem, mesmos responsáveis, mesmos `custom_fields` e `statuses`. Os 357 testes do Python deixam de ser código a reaproveitar e passam a ser especificação executável. |
| Núcleo puro | `render`/`names`; `normalize` (`Edicao` ~ `Edição`); `nameMatch` (`Gabriela Leal` ~ `Gabriela de Moraes Leal`, e `Ana` **não** ~ `Mariana`); `_to_ms` ao meio-dia local; `_add_months` limitando ao fim do mês; `repeat` com rebase das subtarefas; `statuses` exigindo `open` primeiro e um `closed`. |
| Precedência de variável | As 5 camadas de §5.2, e a **origem** declarada no plano em cada caso. |
| Selo em YAML | Delta não apaga o que não foi enviado; comentário e âncora **sobrevivem** a uma escrita de delta; linha curta recusada; arquivo inválido falha com arquivo/selo/campo; `git`-conflito não é tratado em código (é merge, e o teste afirma que o carregador recusa marcador de conflito em vez de aceitar meio arquivo); delta com arquivo sujo **recusa**; delta aplicado gera **um** commit com a mensagem esperada e **não** dá `push`. |
| **`stdout` limpo** | O servidor roda num processo filho, uma ferramenta é chamada, e o teste falha se `stdout` receber byte que não seja JSON-RPC — inclusive com `pino` em modo `pretty` ligado por engano. |
| **MCP Apps** | A capacidade `io.modelcontextprotocol/ui` é declarada; todo `_meta.ui.resourceUri` tem recurso `ui://` registrado e servido com o mime da extensão; o HTML é **arquivo único** (sem `src=` externo, sem `href=` externo); **e o teste de §3.4**: para cada ferramenta com app, o `content` de texto sozinho contém os campos essenciais. |
| Token e segredo | Boot recusa arquivo de token com modo mais frouxo que `600`; **nenhum `pk_` em `execucoes`, `execucao_itens`, `chamadas` nem no log**; `meu_acesso` não devolve o valor em nenhum campo. |
| Registro | `execucoes`/`execucao_itens` gravados inclusive em falha parcial, com os ids criados; append-only recusando `UPDATE`/`DELETE`; a retenção de `chamadas` é a única exceção e está declarada. |
| **Orçamento de requisições** (§8) | A conta do plano bate com o número de chamadas que o cliente falso recebeu, nos 5 templates; balde com relógio falso **e sobrevivendo a reinício do processo**; `X-RateLimit-Remaining` menor que a conta local **rebaixa** o balde; 429 espera até o `Reset`; `POST` de criação que estourou tempo **não** é repetido cegamente; retomada pula nó com `clickup_id` e não duplica; segunda execução entra na fila em vez de concorrer. |
| Guardrails | `aplicar` sem `plan_hash` recusado; `plan_hash` de outro token recusado; sem token, escrita recusa com a frase que diz onde pôr o token. |
| Integração real | **Manual, atrás de flag**, só no space `90177957205`, apagando o que criar. Inclui o contrato dos dois endpoints não documentados (`override_statuses` no `PUT /list/{id}`, `POST /list/{id}/field`), verificados em 19/10/2026. |
| **Teto de resposta** (§3.6) | Toda ferramenta de lista, no pior caso real (5 selos, um mês de execuções, `posts-instagram` inteiro), responde abaixo do orçamento do host mais restrito — o teste mede os caracteres da resposta e falha acima do limite declarado, em vez de confiar no agregado. |
| **Host real** | Manual, com lista no `README`: acoplar no **Claude Code**, no **Claude Desktop** e em **um terceiro host** (Cursor ou VS Code), rodar `meu_acesso` → `planejar` → `aplicar` no space de testes, e conferir que a app renderiza onde há suporte e que o **texto** responde igual onde não há (§3.4, §3.5, §3.6). |

---

## 13. Fases

**A numeração das fases é esta, e o registro vivo delas é a Parte II** — lá cada fase tem tarefa,
critério de pronto e o que de fato ficou feito, com data. Esta seção existia como tabela paralela, e
tabela paralela é o jeito mais confiável de uma das duas envelhecer sem ninguém notar:

| Fase | Entrega | Onde está |
|---|---|---|
| **0 — Fundação local** | repo, guardas, servidor stdio, `meu_acesso`, logger em `stderr`, token, SQLite | §P3 · **encerrada em 26/10/2026** |
| **1 — Selo** | `selos.yaml` com `zod`, cache de membros, importação do CSV, os quatro deltas, `conferir_selos` | §P4 · **fechada** |
| **2 — Templates e plano** | porte de `placeholders`/`assignments`/`buildPlan`, `vars` tipadas, precedência, paridade por golden | §P5 · **fechada** |
| **3a — Ler e custar** | cliente ClickUp com retry/429/balde, `arvore`, `membros`, `planejar` com custo | §P6 · **fechada** |
| **3b — Aplicar** | `aplicar` assíncrono, fila, retomada, registro, `manutencao`, integração real | §P7 · **fechada** |
| **4 — As dashes** | `selo_grade`, `plano`, `execucao`, `conferencia` como MCP Apps | §P8 · **em curso** (4.1 e 4.2 feitas) |
| **4b — As dashes de status** | a dash de vencidas/a vencer/em aberto, por selo e por pessoa — **emenda este escopo** (▲14) | §P8b · **fechada em 28/10/2026** |
| **4c — Tarefa sem template** | `planejar_avulso`: mãe + filhas numa lista que já existe, destino `list:<id>`, datas ditas em prosa, a primeira migração do repo, e o mesmo contrato de confirmação do `aplicar` — **emenda este escopo** (▲17) | §P8e · **fechada em 29/10/2026** |
| **4d — Cobrar tarefa vencida** | `planejar_cobranca` e `cobrar`: comentário com menção em tarefa vencida com responsável, teto de uma por tarefa, e a prévia como padrão — **emenda este escopo** (▲18) | §P8f · **fechada em 30/10/2026** (sem o ensaio real, §P8f.3) |
| **5 — Depois** | §15: `kind: container`, rotinas, `.mcpb`, chaveiro, `exportar_procedencia`, proxy `--http`, template nativo | §P11 · fora deste plano |

A ordem tem dois propósitos: a **1 antes da 2** porque o template de hoje depende da grade do selo
(`assign_by_team`), e portar o motor de plano sem ter de onde tirar os responsáveis significaria
escrever um stub e depois trocá-lo; e as **apps por último** porque são a parte cuja viabilidade
depende de host de terceiro (§3.5) — e o produto precisa estar inteiro **antes** de depender disso.

---

## 14. As questões que estavam em aberto, e onde cada resposta está

Esta seção nasceu como lista de perguntas, e **nenhuma está em aberto hoje**. Ficam as sete, com a
resposta e a data — pergunta sem resposta ao lado é o que faz alguém reabrir uma decisão já tomada.

| # | A pergunta de 23/10/2026 | Resposta |
|---|---|---|
| 1 | **Quem clona o repo, e onde ele mora?** | **B1, decidido em 23/10/2026** (§P1): `lucas-cfrr/clickup-mcp`, privado, **repo único** — `selos/` e `templates/` aqui dentro. O `CLICKUP_DADOS_DIR` deixou de existir. O `master` aceita push direto, com CI obrigatório no PR (B1c) |
| 2 | **O plano do workspace sobe o teto de 100 req/min?** | **Não** — `x-ratelimit-limit: 100` na resposta real, conferido em 23/10/2026 (B2). O §8.10 não precisa de investimento, e o balde continua lendo o teto de uma env |
| 3 | **Quais spaces entram na allowlist, e quem decide?** | **Moot desde 11/11/2026**: a allowlist foi retirada. O space de testes `90177957205` segue existindo e respondendo (B2) |
| 4 | **Todo mundo tem token com escrita nos spaces dos selos?** | Os dois casos estão implementados: sem token, a escrita recusa com a frase que diz onde pôr o token; sem permissão no destino, o 401 do ClickUp é traduzido em vez de repassado |
| 5 | **Os selos são os 5 do `equipes.csv` ou os 14 de `core.business_units`?** | Mantida a decisão do v1: cadastro próprio, divergência aceita e documentada. As duas armadilhas de nome continuam valendo — "Logos Editora" é **entidade fiscal, nunca selo**, e o selo de slug `logoseditora` chama-se **Clube de Filosofia**. (E desde o ▲14 há uma terceira: `Logos Publishing` é o Logos **US**, e o selo `logos` deste cadastro é o Logos **BR**) |
| 6 | **O dashboard Python vai ler o arquivo daqui, e quem faz esse trabalho?** | **Ninguém, e a pergunta morreu** com o **▲16** (28/10/2026): a API Python não será mais usada. O §11.2 fica como porta destrancada |
| 7 | **O corte da escrita do Python continua pendente?** | **Resolvido pelo mesmo ▲16**, e pela raiz: não há mais o que cortar |

---

## 15. Fora de escopo da v1

Com o motivo, para que nada disto seja redescoberto como esquecimento:

- **Servidor HTTP, SPA, login, sessão, papéis, chaves `cuk_`, OAuth 2.1, deploy** — todo o §2 do v2.
  Saiu por premissa, não por esforço: **é um MCP local** (§2.1). Se um dia um cliente MCP remoto
  entrar na conversa, o desenho do v2 está escrito e continua correto — mas aí é outro produto, com
  outro orçamento.
- **Cofre de token cifrado** (`AES-256-GCM`, `key_version`, rotação) — §2.3: chave ao lado do
  arquivo cifrado, na mesma máquina, não protege contra nada que já não tenha os dois. O que entra é
  modo `600` e impressão digital.
- **Chaveiro do sistema** (`secret-tool`/libsecret, `security` do macOS) — melhoria real sobre o
  arquivo `600`, e pequena. Fica para quando o produto estiver em uso.
- **Trilha derivada com `audit_ator()` em modo `exige`** — §6: existe para atribuir ação entre várias
  pessoas num banco compartilhado. Volta no mesmo dia em que o selo voltar para o SQLite (questão 2).
- **REST de leitura para serviço externo, export para R2, `ETag`, cursor, rate limit por chave,
  views curadas por escopo de e-mail** — §11.2: vai para o outro projeto, que lê o arquivo.
- **Sincronização, cache e snapshots do estado do ClickUp** — continuam fora, e agora sem o Python
  para onde apontar (▲16): aqui não há processo que viva sem ninguém conectado (§11.1, §2.4). O que
  **entrou** foi a **leitura sob demanda** da fase 4b, autorizada pelo ▲14 e limitada ao recorte que
  ele mediu — e o dia em que alguém pedir acervo histórico, a resposta é uma fase nova **aqui**, com
  medição na frente, não um cache pendurado.
- **`kind: container` (folder e space)** — o desenho do v1 §6.3 está pronto e correto (um mecanismo,
  `level: folder|space`, `children`/`use:`, validação de ciclo e profundidade). Sai por ordem, não
  por mérito.
- **Rotinas agendadas** — v1 §7: `occurrence_key = <rotina>:<selo>:<competência>` com `UNIQUE`, fuso
  declarado na rotina, falha parcial que **não** libera a chave. Exige um processo que vive sem
  ninguém conectado — e num MCP local isso não existe (§2.4). É o item que mais claramente pede um
  segundo produto, não uma fase.
- **`.mcpb` de instalação em um clique** — resolve distribuição, não produto. §9.4.
- **Host que não fala stdio** (ChatGPT web, que exige Secure MCP Tunnel) — §3.6. Quando aparecer
  necessidade, o caminho é **proxy de prateleira** (`mcp-remote`/`mcp-proxy`) e, só se virar
  recorrente, um `--http` em `127.0.0.1` no mesmo servidor. O que **não** se faz é expor isso à
  internet: aí voltam autenticação, allowlist de origem e todo o v2.
- **Webhooks do ClickUp, Drive e Slack** — é o que o `clickup_integration` faz; outro produto.
- **Template nativo: gravar um template novo em `templates/` por ferramenta** — continua fora, e o
  ▲17 é onde a fronteira ficou escrita. O que **entrou** na fase 4c foi o avesso disto: uma execução
  **sem** template, que monta a espec em memória e **não deixa template atrás**. Gravar template é
  mexer no cadastro em git (§4.1, B1), e cadastro se edita por delta com commit legível — não por uma
  ferramenta que escreve YAML a partir de prosa.
- **Apagar lista, folder, space ou tarefa no ClickUp** — não é ferramenta em nenhuma versão.
- **`descobrar`: apagar ou editar um comentário de cobrança** — não existe, e é o limite da fase 4d
  escrito de propósito. Comentário publicado **não volta**: a notificação já chegou, e apagar o
  comentário depois não desfaz o que a pessoa leu. É por isso que a prévia é o padrão, que `cobrar`
  exige `confirmar` **mais** o hash, e que `max_cobrancas` recusa em vez de cortar — o desfazer é o
  que não existe, então o cuidado fica todo **antes**. E a linha de cima continua intacta: comentar
  não apaga nada.
- **Rollback automático de criação parcial** — o resultado lista tudo que foi criado, com id, e o
  registro guarda. A limpeza é humana, de propósito.
- **Ferramenta MCP que recebe ou devolve o token** — §2.3. Não é "depois": é não.
- **Editar opção de campo personalizado existente** — a API do ClickUp não permite; falha com
  mensagem pedindo para ajustar no ClickUp e rodar de novo.
- **Status por nome em qualquer lugar** — classificação é sempre por **tipo**
  (`open`/`custom`/`done`/`closed`), para suportar lista com status próprios.

---

## Fontes verificadas

**Sobre MCP Apps — lidas em 23/10/2026, é a verificação que o pedido pediu:**

- `modelcontextprotocol.io/extensions/apps/overview` — a extensão, o `_meta.ui.resourceUri`, o
  recurso `ui://`, o iframe sandbox, o JSON-RPC por `postMessage`, e a lista de hosts com suporte
  (Claude, Claude Desktop, VS Code Copilot, M365 Copilot, Goose, Postman, MCPJam, Archestra).
- `modelcontextprotocol.io/extensions/client-matrix` — a matriz por extensão, e a regra de
  **negociação**: o host só usa a extensão se cliente **e** servidor declararem `extensions`.
- `modelcontextprotocol.io/extensions/apps/build` — a mecânica (`registerAppTool`,
  `registerAppResource`, `RESOURCE_MIME_TYPE`, `app.connect()`, `ontoolresult`, `callServerTool`), e
  o bundle de arquivo único com `vite-plugin-singlefile` por causa da CSP.
- `claude.com/docs/connectors/building/mcp-apps/getting-started` — **o caminho local**: exemplos
  rodando por `npx … --stdio` no `claude_desktop_config.json`, a permissão ("Allow"/"Always allow") e
  "the MCP App renders inline in the conversation". É a fonte que sustenta §3.1.
- `claude.com/docs/connectors/building/mcp-apps/troubleshooting` — `ui.domain` **não disponível para
  servidor local stdio**; o limite de ~150 mil caracteres no claude.ai/Desktop e os 25 mil tokens do
  Claude Code (`MAX_MCP_OUTPUT_TOKENS`); `app.connect()` ausente e altura zero como as duas causas
  mais comuns de app invisível; Developer Mode e `Reload MCP Configuration`.
- `code.claude.com/docs/en/mcp` — a doc do Claude Code cobre `tools`, `resources` e `prompts`, e
  **não** menciona app nem `ui://`.
- `anthropics/claude-code#88881` — pedido de renderizar MCP Apps de servidor local, aberto em
  22/08/2026, **fechado como inativo em 16/10/2026** sem implementação.
- `anthropics/claude-ai-mcp#165` — "MCP Apps UI never renders in Claude Desktop", **aberta** desde
  10/04/2026; parte dos casos explicada por falta da declaração de capacidade, parte não. É a
  ressalva de §3.5.
- **Config dos outros hosts (23/10/2026)**: `cursor.com/docs/mcp` (`~/.cursor/mcp.json` ou
  `.cursor/mcp.json`, `type: "stdio"`, interpolação de variável);
  `code.visualstudio.com/docs/copilot/customization/mcp-servers` (`.mcp.json` no workspace ou
  `~/.copilot/mcp-config.json`, `.vscode/mcp.json` depreciado, `mcpServers` portável × `servers` do
  VS Code); `help.openai.com` "Developer mode and MCP apps in ChatGPT" e
  `developers.openai.com/api/docs/guides/tools-connectors-mcp` (desktop/Codex falam stdio; o web
  exige Secure MCP Tunnel).
- **npm, 23/10/2026**: `@modelcontextprotocol/ext-apps` `2.0.3` (peers `core`/`client`/`server`
  `^2.0.0`, `zod ^4.2.0`, Node >=20); `@modelcontextprotocol/server` e `@modelcontextprotocol/core`
  `2.3.1`; `@modelcontextprotocol/sdk` `1.32.1` (a linha antiga, que o `ext-apps@1.7.5` aceita).

**Sobre o produto — as mesmas do v2, que continuam valendo:**

- **Molde do banco**: `apps/parking/api/src/db.ts`, `api/schema/schema.sql`,
  `apps/parking/CLAUDE.md` (lidos em 23/10/2026). O que **não** se aplica mais: `trilha.ts`,
  `googleSso.ts`, `jwt.ts`, `cookies.ts`, `middleware/auth.ts`.
- **Convenções, versões e fronteiras**: `CLAUDE.md` da raiz do `barca-db`; `.github/workflows/fast-gates.yml`;
  `scripts/dev/check-{import-boundaries,migration-numbering,deprecated-deps}.mjs`.
- **Templates e `equipes.csv`**: `clickup-cli/templates/*` — 5 templates, 7 linhas × 5 selos, âncoras
  YAML em dois arquivos.
- **Algoritmo de responsáveis**: `clickup-cli/cucli/core/assignments.py` (`normalize`,
  `_name_pattern`, `resolve_users`).
- **O teto de 100 req/min por token**: informado pelo usuário em 23/10/2026. As contagens de §8.1 são
  derivadas dos próprios templates, não medidas contra a API — medi-las na primeira execução real é o
  que confirma a estimativa.
- **Endpoints do ClickUp v2**: tabela de `clickup-cli/CLAUDE.md`, incluindo os dois não documentados
  (`override_statuses` no `PUT /list/{id}` e `POST /list/{id}/field`), verificados em 19/10/2026 no
  space de testes.
- **Versões do `barca-db`**: `package.json` da raiz (`node >=22.22.0`, `pnpm 11.7.0`) e
  `apps/parking/{api,frontend}/package.json`.

---

# Parte II — O plano: em que ordem, e com que critério de pronto

Deriva da Parte I e **não a re-decide**. Onde esta parte discorda ou acrescenta, está marcado com
**▲** e tem o motivo escrito — são **dezesseis** pontos, quase todos achados de inspeção do código real
(`clickup-cli`), da implementação das fases 0 a 3b, ou de medição contra a API real, não opinião.
**Dois nascem de pedido de produto** e por isso são os únicos que **emendam** a Parte I em vez de a
detalhar: o **▲14**, que põe a leitura de estado de tarefa dentro deste projeto, e o **▲16**, que
aposenta o dashboard Python e com ele a saída de emergência que o ▲14 tinha. Os dois têm decisor e
data no corpo, que é o que separa escolha de produto de argumento que o implementador ganhou. O
**▲15** é o único que mora fora do §P2: ele corrige uma inversão do §3.2 e fica colado na fase que a
cumpre (§P8), porque é lá que alguém vai lê-lo.

A numeração das fases é a do §13.

---

## P0. Estado de partida, conferido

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

## P1. O que bloqueia, e precisa de decisão antes do código

Eram três itens, e **nenhum bloqueia mais nada**: o **B1** foi decidido por inteiro em 23/10/2026
(nas três sub-decisões abaixo), o **B2** foi resolvido no mesmo dia — e o que ele revelou vale mais
que a pré-condição que destravou — e o **B3** deu verde em 27/10/2026, com o resultado escrito no
`README`. Ficam registrados porque é onde as respostas moram.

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

1. **O maior risco da fase 1 desapareceu** (ver §P10): a tarefa 1.5 não precisa de uma sessão de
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

## P2. Os dezenove **▲** — onde este plano acrescenta ao escopo

### ▲19 — A allowlist de destino de escrita foi retirada: o freio antes de escrever é `plan_hash` + `confirmar` · **DECIDIDO em 11/11/2026**

**Retirada, não enfraquecida.** Não há modo "allowlist vazia = tudo liberado": o mecanismo inteiro saiu.
Foram removidos `CLICKUP_WRITE_SCOPE`, `escopoDeEscrita`, `SPACE_DE_TESTES` e
`exigirDestinoPermitido`. O que o §7.2 chamava de allowlist de destino deixou de existir, e as
referências a ela nesta parte (▲4, ▲17, ▲18, 3a.5, 4c.3, §P8c, §P8f) descrevem o que valia até
10/11/2026.

**O que o destino passa a ser.** `aplicar`, `retomar_execucao`, `planejar`, `planejar_avulso` e
`cobrar` conferem o destino **só** por `parsearDestino`: a forma `space:`, `folder:` ou `list:` com o
id em dígitos. Id bem formado vale. O servidor não decide mais *onde* se pode escrever.

**O que ficou como freio antes de escrever.** Dois, e são os que o §4.2 e o ▲17 já exigiam:

- o `plan_hash` amarra o que foi revisado ao que vai ser criado;
- o `confirmar` obrigatório impede que a intenção seja omitida.

A prévia continua sendo o padrão nas três ferramentas que escrevem. Nenhum dos dois freios diz *onde*:
eles dizem *o quê* e *se alguém quis*. Quem monta o `destino` é o modelo, e um id bem formado de outro
space passa em `parsearDestino`. A mitigação que sobra é a que já existia: o destino aparece na prévia
e vai para o registro de execução, e este produto não apaga nada no ClickUp (§15).

**O que mudou na superfície.**

| Onde | Antes | Agora |
|---|---|---|
| `meu_acesso` | devolvia `escrita_permitida_em` | o campo não existe mais |
| `definir_destino_do_template` | devolvia `fora_da_allowlist` | o campo não existe mais |
| Boot, com `CLICKUP_WRITE_SCOPE` ainda no ambiente | a env era lida e valia | `verificarBoot` só **avisa em `stderr`**; **não é mais fatal**, e o servidor sobe |

O aviso no boot existe para a env legada não ficar calada: quem a deixou na config do host acreditava
estar protegido por ela, e agora não está.

**Testes.** Saíram os que afirmavam a recusa por allowlist. Entraram casos de aceitação em
`tests/cobranca-tool.test.ts` e o caso de boot com a env legada em `tests/stdout-limpo.test.ts`. Suíte:
**631 passam**.

**O que este registro não cobre.** O motivo da retirada e o decisor não vieram com o pedido de
registro. Quem decidiu deve acrescentá-los aqui, como o ▲14 e o ▲16 têm: sem eles, a retirada lê como
argumento que o implementador ganhou. Fora desta parte, o `CLAUDE.md` ainda tem a linha da tabela de
fronteiras sobre `list:<id>` literal na allowlist, ancorada em `tests/destino-lista.test.ts`; ela
precisa ser revista junto.

### ▲18 — Cobrar tarefa vencida **emenda** o §11 outra vez: a 4b autorizou ler, isto escreve com base no lido

**Capacidade nova, não dívida** — o terceiro caso do mesmo modelo (4b e 4c): nasce de pedido de
produto, **escreve no ClickUp** e emenda o escopo, então pede um ▲ e uma fase própria.

O que faltava: o produto **lê** estado de tarefa desde a 4b (`consultar_status`, autorizado pelo
▲14) e **cria** tarefa desde a 3b, mas **nada agia sobre o que leu**. Quem via "47 vencidas" na dash
abria o ClickUp e comentava à mão, uma por uma — e por isso não comentava.

**O que isto emenda.** O ▲14 emendou o §11 para permitir **ler** estado de tarefa sob demanda, e
registrou a fronteira: nada de sync, nada de cache de estado, nada de varredura de fundo. Esta fase
não mexe nessa fronteira — continua sendo leitura sob demanda, com a mesma varredura e o mesmo teto
de páginas. O que ela acrescenta é o **verbo**: a leitura passa a poder virar uma escrita, e a
escrita é um comentário mencionando quem tem a tarefa. O §15 ganhou a linha que diz o que isso
**não** traz: não há `descobrar`.

**O risco desta fase não é técnico, é social, e é ele que dita o desenho.** Tecnicamente é um `POST`
por tarefa, sem lista, sem status, sem campo — a escrita mais simples que este produto tem. Só que
uma rodada mal calibrada manda dezenas de notificações para a equipe inteira e **não tem desfazer**:
comentário publicado não volta, e este produto não apaga nada no ClickUp, em nenhuma versão. Daí as
quatro decisões que parecem exageradas e não são:

1. **Prévia é o padrão, e são duas ferramentas.** `planejar_cobranca` não tem como escrever;
   `cobrar` exige `confirmar: true` **e** o `plan_hash` da prévia. É o contrato de 29/10/2026 do
   ▲17, e aqui ele é mais fácil de defender: o que uma chamada não revisada produz não é tarefa a
   mais numa lista, é notificação para outra pessoa.
2. **Não existe chamada ampla por omissão.** Sem `destino` e sem `selo` é **recusa**, não "todos os
   selos do cadastro" — e os dois juntos também recusa. Numa ferramenta que notifica gente, "tudo"
   não é um padrão aceitável.
3. **Teto de UMA cobrança por tarefa, para sempre.** Uma tarefa continua atrasada depois de cobrada,
   e a ferramenta não insiste. Isto **mata o `silencio_dias`** que a issue #23 desenhava: sem "quando
   recobrar", a deduplicação é um `EXISTS` por `task_id` em `cobrancas`, sem nenhuma conta de dia
   local. E `incerto` **consome** o teto junto com `ok`, porque comentário que talvez saiu é pergunta
   que talvez chegou.
4. **`max_cobrancas` é recusa, não corte.** Acima do teto a resposta diz quantas casaram e como
   estreitar. Cortar nas 25 primeiras em silêncio seria a ferramenta decidindo quem não é cobrado.

**E o corte padrão é 0, não 15 — revisto em 30/10/2026, pela primeira rodada real.** `corte: N`
significa "vencida há **mais** de N dias", com limite estrito em dia local; com o padrão em 15, a
primeira cobrança de verdade devolveu **0 candidatas** numa lista com seis tarefas atrasadas. Padrão
que não cobra nada não é cauteloso, é inútil: a cautela desta fase mora nos quatro itens acima, não
em deixar passar o que está atrasado. Com 0, entra tudo o que já venceu e o que vence **hoje** não —
e quem quer só as antigas pede `corte: 15`, que continua querendo dizer 16 dias ou mais.

**E a parte que foi medida antes da primeira linha de código** (issue #23, 29/10/2026): a menção
existe por um campo **não documentado** do `POST /task/{id}/comment`, em duas formas que resolveram —
`{text, type: 'tag'}` e `{text, attributes: {advanced: {id, type: 'user'}}}`. Cinco variantes contra a
API real, cinco `200`. Como o campo não é documentado, a fase grava `mencao_resolvida` em `cobrancas`:
o dia em que o ClickUp mudar isso aparece **no registro**, em vez de aparecer como cobrança que
ninguém viu.

**A variante em uso é a `tag`, por decisão de 30/10/2026 — e ela contraria a medição em dois
pontos.** A medição havia escolhido a `advanced`, porque era a única a passar nos três critérios
(resolveu, o id voltou, o texto saiu em ordem); a primeira cobrança real mostrou que a marcação da
pessoa **não saiu correta** no ClickUp com ela, e quem viu a tela decide. O que a troca custa está
escrito, porque foi medido: na `tag` o `user` enviado **não volta** no `GET`, então a conferência
passa a ser por **texto do bloco** e não afirma *qual* pessoa foi marcada; e o `comment_text` saiu
**fora de ordem** (`", essa tarefa já foi concluída?@Lucas Ferreira"`), o que importa porque é ele que
vai para a notificação e para o e-mail. E há um buraco de procedência: o corpo do `POST` da variante
`tag` **não** ficou registrado na issue (só o eco do `GET`) e o script da medição não existe mais —
então a forma enviada é a do eco, e é o ensaio real que a confirma.

**O `assignee` fica fora**, e isso foi ida e volta no mesmo dia: entrou por ser o único caminho
**documentado** que notifica (decisão 6 da issue) e saiu junto com a troca de variante, por ser campo
**não medido** na companhia dos blocos — e a lição 3 da medição é que misturar campos neste endpoint
não é neutro. A consequência é a resposta não poder afirmar que alguém foi notificado: ela diz
**"menção postada, notificação não conferida"**, e é o ensaio real que resolve isso.

**E o `assignee` vai junto com os blocos** — decisão 6 da issue, e vale dizer que a primeira versão
desta fase o **omitiu** por conta própria, tratando a variante não medida como reprovada. Está
errado: a menção de verdade mora num campo **não documentado**, então sem o `assignee` nada garante
que alguém foi avisado — e a ferramenta responderia "cobrado" apoiada só nisso, que é o pior modo de
falha que a issue descreve. O `assignee` é o **único** caminho documentado que notifica: comentário
atribuído entra na caixa de "comments assigned to me" da pessoa. A API tem **um**, não vários, então
ele vai para a **primeira** pessoa da tarefa, as demais ficam mencionadas nos blocos, e a resposta diz
a lista completa. O risco de misturar campos (lição 3 da medição) é entre os dois campos de **texto**,
`comment` e `comment_text`; a própria medição postou `comment_text` **com** `assignee` e o assignee
pegou. Ainda assim a combinação é **não medida**, e é o primeiro item do ensaio real.

**O que a allowlist NÃO precisou.** *(Retirada inteira em 11/11/2026, ▲19; o parágrafo registra o
que valia até 10/11.)* A issue desenhava uma regra nova ("exige o space da tarefa"),
porque o desenho dela não tinha `destino` na entrada. Com `destino`, a allowlist de escrita da 4c
serve como está, com o casamento literal: `space:X` liberado **não** autoriza `list:Y` dentro de `X`.
Uma decisão a menos, e nenhuma linha nova de guarda.

### ▲17 — Tarefa sem template **emenda** o §15, e não grava template nenhum

**Capacidade nova, não dívida** — o mesmo modelo da fase 4b: nasce de pedido de produto e emenda o
escopo, então pede um ▲ e uma fase própria, não um remendo numa fase de interface.

O que faltava: **toda** escrita deste servidor passava por um dos cinco templates de
`templates/*.yaml`. Para um conjunto de tarefas que **não repete** — pedido de cliente, uma frente que
nasce e morre — a saída era commitar um template de uso único em git, ou criar à mão no ClickUp e
perder o registro de execução inteiro.

**O que isto emenda, e o que não.** O "template nativo" está fora de escopo desde o começo — a linha
da fase 5 no §13 o lista entre o que fica para depois —, e isto **não é aquilo**: não grava arquivo em
`templates/`, não entra no cadastro em git, não deixa template atrás. É uma execução **sem** template,
e o §15 ganhou a linha que diz exatamente isso. O §8 (D8, `kind: list` só) continua valendo: `list:<id>` não
é `kind: container` — não cria folder nem space, e a hierarquia de criação não muda.

**A decisão de desenho é template efêmero, e não uma segunda porta de escrita.** A ferramenta monta
em memória o mesmo `Template` que o `parse.ts` produz ao ler YAML, e entra no caminho que já existe:
`buildPlan` → `aplicarPlano`. O motivo é que aquele caminho carrega **seis garantias** que uma porta
nova teria de reimplementar ou abandonar em silêncio — `plan_hash`, custo impresso antes (§8.2),
allowlist de destino (§7.2), trava + balde (§8.6, §8.7), registro append-only com retomada (§6, §8.5)
e reconciliação de incertos (§8.8). Uma `criar_tarefa` que faz `POST /list/{id}/task` direto não tem
nenhuma delas, e uma falha no meio deixaria a mãe criada e metade das filhas, sem nada que soubesse
retomar.

**E duas coisas que esta emenda obriga a dizer em voz alta.** A primeira: `planejar_avulso` com
`confirmar: true` **escreve**, então a frase "`aplicar` é a única ferramenta deste servidor que
escreve" deixou de ser verdade, e a descrição do `aplicar` passou a dizer "uma das **duas**". Fingir
o contrário seria pior que a emenda, porque a descrição é o que o modelo lê para decidir. A segunda:
é **um tool só, em dois modos**, e não `planejar_avulso` → `aplicar` — o `aplicar` remonta o plano a
partir de `template` + `vars`, e uma espec efêmera não tem arquivo para remontar; dar um argumento
`espec` ao `aplicar` seria exatamente a segunda porta que o desenho evita.

**E o "atalho de uma chamada" da issue foi DESFEITO, em 29/10/2026.** A issue desenhava
`confirmar: true` podendo criar na primeira invocação, com dois argumentos: obrigar duas chamadas para
três tarefas é cerimônia, e a revisão humana se perderia "por escolha declarada de quem chamou". O
primeiro continua verdadeiro; o segundo é o que não se sustenta — **num host, quem monta os
argumentos é o modelo**, e `confirmar: true` na primeira chamada é uma criação que ninguém viu. Não é
escolha declarada de quem pediu: é omissão do desenho, com a aparência de escolha. Então o contrato de
escrita passou a ser **o mesmo do `aplicar`**: `confirmar` é campo **obrigatório** do `inputSchema`
(quem chama declara a intenção, nunca a omite) e `confirmar: true` **exige o `plan_hash`** de um
planejamento anterior. São duas chamadas: planeja → alguém lê o texto → confirma com o hash. É o §4.2
valendo aqui como vale lá — o hash amarra o que foi revisado ao que vai ser criado —, e a recusa por
hash **ausente** tem frase própria, que fala de revisão pulada e não de template editado: quem chamou
sem hash não errou o hash.

A fase é a **4c**, no §P8e.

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

### ▲16 — O dashboard Python sai de cena, e com ele a saída de emergência do ▲14

**Decidido em 28/10/2026, por quem decide produto**: a API Python não será mais usada. Isto não é
achado de código — é escolha, e ela contradizia duas coisas que o §11 afirmava, então vem com data e
decisor como o ▲14 veio. As duas já estão corrigidas lá, com a tarja que aponta para cá.

**O que cai.** O §11.1 sustentava "estado do ClickUp fica fora" em três pernas, e a mais forte era
*"já está feito, em ~1500 linhas de Python com números conferidos contra o ClickUp real e um painel
em pé — reescrever aqui seria trocar código provado por código novo sem ganho"*. Código provado que
ninguém mais roda não é código provado: é código. E o §11.2 desenhava uma ponte **que é um arquivo**
— o dashboard lendo `dados.db` em modo somente-leitura e juntando pelo id que o `execucao_itens`
guarda. A ponte continua tecnicamente de pé; o que ela perdeu é **o outro lado**.

**O que isso NÃO muda: a F4b inteira.** A medição do ▲14 nunca se apoiou na existência do Python —
579 tarefas e 6 requisições na janela dos quatro spaces é um número sobre a API do ClickUp, e ele
vale igual. O desenho das cinco tarefas fica como está.

**O que muda é a saída de emergência**, que em dois lugares dizia "a resposta é o cache do Python
(§11.2)": o teto de páginas da 4b.2 e a linha de risco do §P10. Recusa que manda a pessoa para um
projeto aposentado é pior que recusa nenhuma — é porta fechada com placa de saída. No lugar entra a
forma que este repo já usa, a **recusa com informação** do ▲12: acima do teto, a resposta diz **o que
estreitar** (menos spaces, janela menor) e diz que passar do que o ▲14 mediu **precisa de medição
nova e de uma decisão sobre onde o acervo histórico vai morar**. A pergunta deixa de ter resposta
pronta e passa a ter dono — que é este repo.

**E o cache em tabela continua fora, pelo motivo que sobreviveu.** Dos quatro argumentos contra, o
quarto era "quando pedirem acervo histórico, a resposta é o outro projeto", e esse morreu com o
Python. Os três que importam não dependiam dele: 6 requisições contra uma rajada de 15 não precisam
de cache; **dado velho é o modo de falha mais caro que uma dash de status tem** (a tela não tem como
parecer desatualizada, e "164 vencidas" de vinte minutos atrás está errado justo quando importa); e o
banco é casa de registro append-only, onde estado mutável do ClickUp viraria a tabela que alguém
consulta pensando que é procedência. O dia em que um cache for a resposta, ele entra **aqui**, como
fase com medição na frente — não como tabela pendurada na 4b.2.

**Uma consequência de prioridade, que é o único efeito prático imediato.** Com o painel aposentado, a
dash de status não é mais a quinta view: é **o único lugar onde "o que está vencido" tem resposta**.
Ela deixa de competir com as views 4.3–4.5 em pé de igualdade — elas melhoram o que já funciona por
texto, e a F4b passa a cobrir o que não tem substituto nenhum.

**O que fica latente, e não é trabalho.** O §11.2 segue valendo como porta destrancada: `dados.db` é
legível em `mode=ro` e o `manutencao` já produz snapshot `VACUUM INTO`, a custo zero e sem superfície
nova. O `exportar_procedencia` já era "pequena, e só entra quando pedida" — agora ninguém está
pedindo. Nada a remover; só ninguém do outro lado.

### ▲14 — Ler estado de tarefa **emenda** o §11, e a medição é o que autoriza a emenda

**Decidido em 27/10/2026, por pedido**, e medido no mesmo dia. Este é o único ▲ que nasce de pedido e
não de achado de código, e o único que **contradiz** uma decisão escrita — então o porquê vem antes do
quê, e o decisor vem antes dos dois. Fica dito porque todo o resto deste plano tem decisor e data
(`B1 — DECIDIDO em 23/10/2026`), e uma emenda sem eles leria como argumento que o implementador
ganhou, em vez de escolha de produto.

O §11 tinha, até esta emenda, uma linha de tabela que dizia: **"Estado do trabalho — progresso,
atraso, volume por selo → ClickUp; o cache é do dashboard Python → Não aqui, e agora nem por
discussão."** As dashes de status pedem exatamente isso. Não dá para implementá-las e deixar aquela
linha de pé sem que a próxima pessoa encontre código que contradiz o escopo e não saiba qual dos dois
vale — **então a linha foi reescrita no §11, e não só contestada aqui**. É o que a fusão dos dois
documentos, em 28/10/2026, fez com todas as contradições deste tipo: a afirmação muda onde ela mora.

**Os três impedimentos do §11.1, conferidos um por um.** Dois deles não eram sobre leitura:

| Impedimento | Vale para leitura sob demanda? |
|---|---|
| "Não haveria de quem usar o token numa varredura de fundo" | **Não.** Não há varredura de fundo: há uma pessoa que abriu a dash e está olhando. O token é o dela |
| "Não há processo — um sync noturno precisaria de um daemon" | **Não.** A leitura vive dentro da chamada, como `arvore` e `membros` já vivem. Nada de daemon |
| "165–183 s de requisições contínuas para 11,4 mil tarefas deixaria qualquer `aplicar` sem ficha" | **Valia, e era o eixo. A medição o derrubou** — ver abaixo |

**A medição, em 27/10/2026, contra a API real**, nos quatro spaces, `subtasks=true`, janela
`[-30d, +30d]` — **segunda rodada, e é esta que vale**:

| Pergunta | Tarefas | Requisições |
|---|---|---|
| **Vencidas no último mês** | **164** | — |
| **A vencer nesta semana** | **83** | — |
| **Em aberto** (o denominador) | **275** | — |
| *A varredura inteira, que responde as três* | *579 lidas* | **6** |

O impedimento do volume era sobre **11,4 mil tarefas no workspace inteiro**. A janela de um mês dos
quatro spaces de selo tem **579 tarefas** e custa **6 requisições** — contra uma rajada de 15 no balde.
O §11.1 não estava errado; ele media outra coisa.

**A primeira rodada errou por 2,8×, e o erro era de conceito.** Ela deu **453** vencidas. Na API do
ClickUp cada status tem um `type` — `open`, `custom`, `done`, `closed` — e `include_closed=false`
exclui **só** o tipo `closed`: **tarefa em status de tipo `done` continua vindo**. Na janela medida são
**298 `done` e 6 `closed` de 579**, ou seja **mais da metade**; no recorte de vencidas, **289 tarefas
prontas estavam sendo contadas como vencidas**.

Isso não é contagem inflada — é o número de manchete da dash medindo a coisa errada, e virou o teste
nomeado da 4b.2. E tem uma assimetria que explica por que o defeito era difícil de ver: **"a vencer
nesta semana" quase não mudou** (84 → 83), porque tarefa com vencimento no futuro raramente já está
pronta. Só o recorte de **vencidas** colapsa — que é justamente o que a dash existe para mostrar.

**E o número reorganiza o desenho, em três consequências que nenhuma estimativa daria:**

1. **Uma varredura só, de 6 requisições, responde tudo.** Como o acervo inteiro com data custa 6, não
   se faz uma consulta por janela (que custaria 5 + 1 + 6 = 12): faz-se **uma** varredura sem filtro
   de data e as três janelas saem como **filtro local**. Metade do custo, e um único ponto de verdade.
2. **Então o controle de janela também é de graça.** Era a ressalva que eu tinha escrito antes de
   medir — "mudar de 30 para 90 dias é consulta nova, e a interface tem de mostrar que custa". **Não
   é**: com os quatro recortes pré-calculados na mesma varredura, trocar de janela é refiltrar o que
   já está no iframe. Nenhum controle da dash gasta requisição depois da primeira.
3. **O "total janelado" que eu ia recomendar é desnecessário.** O total absoluto cabe. A recomendação
   de janelar o denominador existia só para fugir de uma paginação que, medida, tem 6 páginas.

**"Em aberto" é a definição que a dash usa, e ela substitui "total".** Decidido em 27/10/2026: o
denominador da dash **não** se chama "tarefas totais" — chama-se **tarefas em aberto**, e é
*tarefa que tem data de vencimento **e** cujo status tem tipo diferente de `done` (e de `closed`)*.
A troca de nome não é cosmética: "total" numa tela é lido como *todas as tarefas*, e este número
nunca foi isso — tarefa sem data de vencimento é invisível para a dash inteira, por pedido
(§8b.1). Chamando de "em aberto", o que o número exclui fica dito pelo próprio nome, e o ponto cego
deixa de precisar de legenda.

**A varredura é janelada, e isso é o que dá validade de prazo à emenda.** A dash filtra até o último
mês, então a janela é `[-30d, +30d]` — e a consequência importa mais que o parâmetro: a varredura
passa a ser limitada pelo **fluxo** (um mês de produção de template, ~500 tarefas) e **não cresce com
o histórico**. A primeira rodada mediu `due_date_gt=1`, sem teto superior, que é o que cresceria para
sempre: `posts-instagram` são 124 tarefas com data por execução, e o acervo só encolhe quando alguém
fecha tarefa — que é justamente o que a dash existe para revelar que não está acontecendo. Com janela,
o teto de páginas da 4b.2 deixa de ser defesa contra deriva e passa a ser rede de segurança.

**O que a emenda NÃO autoriza, e precisa ficar escrito junto:** o §11.1 continua de pé para o que ele
de fato decidia — **não há sync, não há cache de estado, não há varredura de fundo, e o acervo
histórico continua sendo do dashboard Python.** Incluir `done`/`closed`, ou tirar o teto superior da
janela, devolve o problema de volume que o §11.1 descreve — porque aí o número vira o acervo
histórico. A emenda é estreita de propósito: **leitura sob demanda, dos quatro spaces de selo, de
tarefas em aberto com data de vencimento, numa janela de um mês para trás.** Fora disso, §11.

**E a ponte do §11.2 não inverte** — nem naquela época, nem agora que ela não tem mais o outro lado
(▲16). Esta dash não é um segundo dashboard: é o estado que **o selo** precisa mostrar ao lado da
procedência que só existe aqui.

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
| **Transferir para a `LOGOS-Editora`** | uma operação no GitHub, zero código | Dá ruleset se o plano da org permitir, e resolve **de uma vez** o risco de §P10 (convidar colaborador um a um). É a saída que resolve dois problemas |
| **GitHub Pro / repo público** | decisão de compra / de exposição | Fora do que este plano decide |

---

## P3. Fase 0 — Fundação local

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

### P3.1 O que falta para FECHAR a fase 0

**O código está completo.** 44 testes verdes, CI verde, as quatro guardas reprovando violação
plantada. O que resta são três itens, e nenhum é código:

| # | O que | Quem | Como se sabe que fechou |
|---|---|---|---|
| **F1** | **Acoplar nos três hosts** e rodar `meu_acesso` em cada um: Claude Code, Claude Desktop e um terceiro (Cursor ou VS Code). Os quatro trechos de config estão no `README` | só na máquina de alguém | `meu_acesso` responde impressão digital nos três. O handshake está provado em processo filho; o que o host de verdade acrescenta é surpresa de caminho absoluto, de `node` fora do `PATH` do app e de permissão |
| ~~**F2**~~ | ~~**Tarefa 0.8 (B3), o teste de dez minutos**~~ → **FEITO em 27/10/2026: renderizou**, e interativo (o globo do `server-map` responde a arrasto) | feito na máquina com o Desktop | ✔ Os três campos do fim do `README` preenchidos: 27/10/2026, Claude Desktop **3.6556.2 (Linux)**, `@modelcontextprotocol/server-map` 2.0.4. **A fase 4 está destravada**, e o cenário da issue `claude-ai-mcp#165` não se aplica a servidor stdio aqui |
| **F3** | **Decidir o ▲8**: aceitar sem branch protection, pôr um `pre-push`, ou transferir o repo para a `LOGOS-Editora` | decisão | Está escrito aqui. A de melhor retorno é a transferência: resolve o ruleset **e** o risco de §P10 (convidar colaborador um a um para a grade de selo) |

O **B2 está resolvido** (token registrado e conferido contra a API), então **a fase 1 está
destravada** assim que a 0 fechar.

**Fechado em 26/10/2026, com F2 e F3 abertos.** O que o F1 entregou: o Claude Code está acoplado e
`meu_acesso` responde a impressão digital nele, inclusive por `.mcp.json` de projeto (conferido em
`~/teste-mcp`, com o handshake completo e `stdout` só JSON-RPC). **Claude Desktop e Cursor não estão
instalados nesta máquina**, então as outras duas pernas do F1 e o **F2 inteiro** continuam esperando
uma máquina com eles — e o F2 é o que destrava ou adia a fase 4. O **F3** segue por decidir; nada da
fase 1 depende dele.

---

## P4. Fase 1 — Selo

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

## P5. Fase 2 — Templates e plano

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

## P6. Fase 3a — Ler o ClickUp, e saber o custo (**▲4**)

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

## P7. Fase 3b — Aplicar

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

## P8. Fase 4 — As dashes

**B3 deu verde em 27/10/2026** (F2, registrado no `README` com as versões): o exemplo oficial em
stdio renderizou no Claude Desktop, e interativo. Entrega: as 4 views de §3.3. A quinta view — a
dash de **status** — é a **fase 4b**, porque emenda o escopo (**▲14**) e precisa de leitura de estado
de tarefa, que nenhuma ferramenta de hoje faz.

| # | Tarefa | Pronto quando |
|---|---|---|
| 4.1 ✔ | `vite` + `vite-plugin-singlefile`, tokens `--cu-*` embutidos, **zero origem externa**; `registerAppResource` com `text/html;profile=mcp-app`; **sem `ui.domain`** | **Feito em 27/10/2026.** `tests/apps.test.ts`: 7 casos sobre o HTML **construído**, e a violação plantada (um `<link>` para o Google Fonts) reprova |
| 4.2 ✔ | `plano` — custo na linha de cima, árvore, datas legíveis, responsáveis por nome, **qual linha casou com qual tarefa**, origem de variável, e o botão que chama `aplicar` com o `plan_hash` | **Feito em 27/10/2026.** A árvore do `planejar` passou de linhas de texto a **nós estruturados**, e o texto é derivado deles — uma fonte só (§8.2) |
| 4.3 | `execucao` — progresso em requisições por `callServerTool('status_execucao')`, **sem gastar ficha do ClickUp** | Atualiza sem tocar a API |
| 4.4 | `selo_grade` — grade clicável chamando **exatamente os 4 deltas** da fase 1 | Nenhuma segunda implementação de escrita |
| 4.5 | `conferencia` — a deriva em tabela, com ação de corrigir por linha | — |
| 4.6 | **O teste de §3.4, para cada ferramenta com `_meta.ui`**: o `content` de texto **sozinho** contém os campos essenciais | Verde; e as mesmas ferramentas respondem completas **no Claude Code e num terceiro host** |

Primeira página + agregado na resposta inicial; detalhe por `callServerTool` (§3.2).

### P8.1 O que a 4.1 entregou, e as três decisões que ela tomou

**Feito em 27/10/2026.** O andaime, e as decisões que as views 4.2–4.5 herdam sem reabrir:

- **O fonte das dashes mora em `apps/`, fora de `src/`.** É o único código do repo que roda no
  navegador, e não no processo do servidor: `pnpm typecheck` precisa de DOM ali e de Node aqui (daí
  `apps/tsconfig.json` e `typecheck:apps`). A guarda de `stdout` continua valendo onde ela importa,
  que é `src/`; o `no-console` do `oxlint` é global e cobre os dois.
- **Um build de `vite` por view**, em `scripts/construir-apps.mjs`. O `vite-plugin-singlefile` só
  desliga o code splitting com **uma** entrada; com as views dividindo `apps/comum/`, um build
  multi-entrada deixaria o chunk compartilhado fora do HTML. Isso **não falha no build** — falha como
  app que não renderiza na máquina de outra pessoa, que é o sintoma mais caro que esta fase tem.
- **Uma ferramenta de diagnóstico, `diagnostico_de_app`**, com `_meta.ui` apontando para o andaime.
  Andaime que não se consegue renderizar não é andaime: o que o B3 mediu foi o exemplo oficial da
  Anthropic, não o nosso. Ela responde a pergunta que custa a tarde — *o host declarou a extensão de
  UI?* — e responde **em texto**, que é o §3.4 pelo caminho mais curto.

**E renderizou, em 27/10/2026, no modo agente do Claude** (`local-agent-mode-clickup`, host
`Claude 1.0.0`). Isto é a prova que o teste de arquivo não dá, e é o B3 aplicado ao **nosso** app em
vez do exemplo oficial — os quatro passos que o andaime mede deram verde na tela: handshake fechado,
`ontoolresult` chegou, altura de **251 px** (não-zero) e o mime aceito. De quebra, mata a suspeita de
tamanho: **215 KB de recurso hidratam sem problema**, então as views 4.2–4.5 não precisam orçar o
bundle — só a resposta de ferramenta, que é o que o §3.6 já manda orçar.

O `callServerTool` fechou o quarto passo no mesmo dia, com um clique no botão do andaime: a volta
funciona e o `autoResize` reportou a altura nova (251 px → 416 px).

Dois achados operacionais vieram junto, e os dois são trabalho poupado nas views 4.2–4.5:

- **O modo agente não era reconhecido** pelo `identificarHost` e caía em `outro`, que declara
  `renderizaApp: false` — o servidor achava que este host não renderiza enquanto ele renderizava.
  Corrigido por **prefixo**: o nome traz o conector no fim (`local-agent-mode-clickup`), e casar a
  string inteira daria um host novo a cada servidor acoplado.
- **O texto que chega ao app não é o mesmo nos dois caminhos.** Por `callServerTool` vem o
  `comoTexto` da ferramenta, em prosa; por `ontoolresult` vem o `structuredContent` serializado em
  JSON. Quem monta o bloco encaminhado é o host, não nós — então **view lê `structuredContent`**, e
  o texto fica para falha e depuração. Está escrito no `texto()` de `apps/comum/ponte.ts`, que é
  onde alguém vai tropeçar nisso. O §3.4 não muda: lá o texto é o que vai para quem **não** tem app,
  e esse caminho não passa pelo host do iframe. (O avesso disto — reabrir a conversa e **não** receber
  `structuredContent` nenhum — é o **§P8d**, e custou uma dash mostrando JSON no lugar do gráfico.)

A guarda, `tests/apps.test.ts`, lê o HTML **construído** e não o fonte, nas duas direções da tabela
`APPS` × `apps/*.html` × `dist/apps/*.html`. O motivo é o do item do meio: ninguém escreve uma URL
externa à mão num app: ela entra pelo `vite`. E `tests/preparar-apps.ts` constrói antes da suíte,
sempre — artefato velho faria a guarda aprovar um app que não é o do repositório, e falta de
`dist/apps/` a faria reprovar por motivo falso, que é como guarda perde credibilidade.

### P8.2 O que a 4.2 entregou, e a troca que ela fez no contrato do `planejar`

**Feito em 27/10/2026.** A dash do plano (`apps/plano.ts`), e o `planejar` agora é ferramenta de app
— `registerAppTool` com `_meta.ui`, como o andaime.

A tela está na ordem da decisão, que é a mesma ordem do texto (§8.2 do escopo): **custo primeiro**,
depois o que vai ser criado, depois a origem de cada variável, e por último a árvore — que é onde se
revisa o casamento por "contém" (armadilha 2), com a linha que casou e **quem entrou por ela**, por
tarefa.

**A troca:** o campo `arvore: string[]` saiu do `SAIDA_PLANEJAR` e entrou `tarefas: No[]`, achatado
com `profundidade`. O texto do §3.4 **não mudou** — `linhasDaArvore()` o deriva dos mesmos nós, e os
testes de texto continuam passando. Três razões, em ordem de peso:

- **Uma fonte só.** Manter as duas (strings para o texto, objetos para a tela) é como a dash passa a
  mostrar um casamento que o texto não mostra, e o §3.4 diz que o texto é o contrato.
- **Achatado, e não aninhado**, porque `z.lazy` gera `$ref` no `outputSchema` publicado — e aí o
  `additionalProperties: false` deixa de ser legível de fora, que é exatamente o defeito do
  `custo.segundos` que `tests/contrato-de-saida.test.ts` nasceu para pegar.
- **Data em ISO no estruturado, `dd/mm` no texto.** Num plano que atravessa o ano, `03/01` não diz
  qual. E no navegador isso é a armadilha 4 de novo: `new Date('2026-11-03')` é meia-noite **UTC**, que
  em `America/Sao_Paulo` é o dia 2 às 21h — a tela mostraria o dia anterior ao que o ClickUp vai
  gravar. A view monta a data por componentes locais, com o porquê escrito ao lado.

**O orçamento do §3.6 foi o que doeu, e foi medido.** O nó estruturado custa mais que a linha de
texto: o `posts-instagram` com `limite: 999` (120 nós) foi de 12 mil para 19,8 mil caracteres. A
guarda da 3a.6 apertou em vez de afrouxar — ela agora afirma **duas** coisas, porque eram duas
perguntas diferentes: o **padrão** (60 nós, ~11 mil) cabe num sexto do teto do Claude Code, e é o que
toda chamada paga; o `limite: 999` é pedido explícito de ver tudo e cabe num quarto. O que sustenta
isso é o `limite` — e é também o que faz a dash pedir o resto por `callServerTool`, que é o §3.2 ao pé
da letra.

**O botão de aplicar é de dois toques.** O `aplicar` já exige `confirmar: true` para provar que
alguém quis criar (3b.7), mas num iframe um clique sem volta cria 124 tarefas e este servidor **não
tem ferramenta que apague nada**. O primeiro toque mostra o número, o segundo cria. Dois detalhes que
vieram da mecânica, não do gosto: a chamada vai com `aguardar_segundos: 0` — a espera dentro da
chamada (▲13) é para quem acompanha por texto, e segurar o `callServerTool` por minutos deixaria o
iframe mudo justamente enquanto há progresso a mostrar (que é a dash 4.3) — e **sem `destino` o botão
nem aparece**, porque `destino` é obrigatório no `aplicar`: no lugar dele fica a frase que diz o que
preencher, em vez de um clique que falha.

E uma guarda nova, do ▲15: `tests/apps.test.ts` afirma que **nenhuma view atribui `ontoolresult`** e
que toda view passa pelo `conectar()` da ponte. A forma da violação é a atribuição e não a palavra —
o andaime *mostra* `ontoolresult` como rótulo na tela, e proibir a palavra proibiria dizer qual dos
quatro passos falhou. A violação plantada reprova.

### ▲15 — O handler vem **antes** do `connect`, não depois

O §3.2 do escopo e o critério de pronto da 4.2 diziam "**`app.connect()` antes de registrar
handler**". **Está invertido**, e a fonte é a doc do próprio pacote que a tarefa manda usar: o
`@modelcontextprotocol/ext-apps` 2.0.3 repete, em cada setter de notificação, *"Register handlers
before calling `connect` to avoid missing notifications"* — e o `App` chega a **lançar erro** se o
mesmo método for registrado duas vezes.

O motivo é de corrida, não de estilo: o host manda o `ui/notifications/tool-result` logo depois do
handshake, e quem registra o `ontoolresult` **depois** do `connect` perde o primeiro dado — a dash
nasce vazia e o sintoma é "o app abriu mas não mostra nada", que se parece com erro de dado.

Por isso `apps/comum/ponte.ts` recebe o handler **como argumento** de `conectar()`: a ordem deixa de
ser disciplina de quem escreve a view e passa a ser impossível de errar. As views 4.2–4.5 não
registram handler nenhum à mão.

---

## P8b. Fase 4b — As dashes de status (**▲14**)

**FECHADA em 28/10/2026**, as cinco tarefas. **Emenda o §11 do escopo**, e o ▲14 é a justificativa
inteira — não começar sem lê-lo. Entrega: uma
dash que responde, para os quatro spaces de selo, *o que está vencido, o que vence nesta semana,
quantas estão em aberto, e como isso se distribui por pessoa*. **Nada escreve no ClickUp.**

**"Em aberto" quer dizer:** tem data de vencimento **e** o tipo do status não é `done` nem `closed`
(▲14). É o denominador da dash, e **não** se chama "total" de propósito.

Depende da **4.1** (o andaime de arquivo único) e de mais nada da fase 4 — as outras quatro views são
independentes desta.

**Os quatro spaces**, que a sua tabela fixou e que o `selos.yaml:94-96` esperava desde 23/10 ("os
outros quatro ficam sem `space_padrao` até saírem do `arvore` — id de space chutado criaria lista no
lugar errado").

O `Logos Publishing` fica fora, e o motivo **não** é recorte de dash: **`Logos Publishing` é o Logos
US, e o selo `logos` deste cadastro é o Logos BR** (space "Logos Editora"). São duas operações, não
dois nomes da mesma. Então ele não está excluído da dash — ele **não é um selo deste cadastro**, e no
dia em que for, entra pelo caminho normal: um selo novo no `selos.yaml` com o `space_padrao` dele, e a
dash o mostra **sem uma linha de código nova**. É o que a 4b.1 compra ao proibir id de space em
`src/`. Vale uma consequência de nomenclatura: com duas operações Logos no mundo, o `nome: Logos` do
cadastro fica ambíguo para quem lê de fora — não é problema hoje (o slug `logos` é único e `lerSelo`
já recusa slug ambíguo, tarefa 1.1), e é o tipo de coisa que custa caro de renomear depois que virou
`assignee` em plano registrado.

| Selo (slug no cadastro) | Space | ID |
|---|---|---|
| `realpolitik` | RealPolitik | `90177808971` |
| `logos` | Logos Editora | `90177781035` |
| `timeless` | Timeless | `90177808978` |
| `psicologia` | Clube de Psicologia | `90177808977` |

| # | Tarefa | Pronto quando |
|---|---|---|
| 4b.1 ✔ | Os quatro `space_padrao` entram no `selos.yaml` **por delta da fase 1**, não por edição à mão — é a maquinaria que já existe e que gera o commit legível. E o mapa selo→space passa a ser **lido do cadastro**, nunca constante em código: é dado de equipe (§4.1) | ✔ `lerSelo('logos').space_padrao` devolve o id · ✔ um teste afirma que **nenhum id de space está escrito em `src/`** · ✔ selo sem `space_padrao` (hoje, nenhum dos quatro) é **recusado com a frase que diz onde preencher**, não ignorado |
| 4b.2 ✔ | `core/clickup/tarefas.ts`: a varredura paginada do `GET /team/{id}/task`, com `space_ids[]` repetido para os quatro, **janela `[-30d, +30d]`** em `due_date_gt`/`due_date_lt`, `include_closed=false`, `subtasks` **explícito**. Passa pelo cliente da 3a.1 — logo tem balde, retry e 429 de graça | ✔ **uma** varredura responde os três números, e o teste afirma que trocar de recorte **não dispara requisição** · ✔ **o tipo do status é filtrado aqui, não na tela**: `done` e `closed` fora, e há um teste com tarefa `done` vencida afirmando que ela **não** conta como vencida — é o defeito que a primeira medição tinha · ✔ a última página é detectada por `last_page`, com caso para "exatamente 100 na última" (contar `length < 100` erraria aí) · ✔ **teto de páginas com recusa**: acima dele a resposta diz que o acervo passou do que o ▲14 mediu e **o que estreitar** — menos spaces, janela menor —, em vez de varrer calado. A saída não é mais o Python (**▲16**): passar do teto pede medição nova e decisão sobre onde o acervo histórico mora |
| 4b.3 ✔ | `consultar_status`, a ferramenta — **o texto primeiro** (§3.4). Devolve os recortes pré-calculados na mesma varredura (vencidas no mês, esta semana, próximos 30 dias, e o **em aberto** como denominador), por selo e por pessoa, mais detalhe **limitado** | ✔ o teste da 3a.6 roda para esta ferramenta também: cabe nos **80 mil caracteres** do Claude Code · ✔ as **571 tarefas cruas nunca cruzam a fronteira do MCP** — o que sai é agregado, e isso é medido · ✔ o texto sozinho tem os três números e os cinco maiores por pessoa |
| 4b.4 ✔ | A dash `status`: chips de selo, chips de pessoa, seletor de janela, e os **dois gráficos** (tarefas por pessoa · vencidas por pessoa) em **SVG inline desenhado à mão** — biblioteca de chart é origem externa e a CSP recusa (armadilha 3). Barra **horizontal**, porque os nomes são longos: a 1.5 descobriu isso com `Gustavo Sanches Moreira Osório` | ✔ **todo** filtro é local: zero `callServerTool` depois da resposta inicial · ✔ o número de **tarefas sem responsável** está na tela ao lado dos gráficos, não em nota de pé — são 68 das 275, um quarto do denominador · ✔ `subtasks` à vista, porque incluir ou não muda todos os números · ✔ os **status de tipo `custom`** aparecem listados com a contagem de cada (§P8b.1, achado 3) |
| 4b.5 ✔ | A guarda do orçamento: um teste que afirma que a dash inteira custa **≤ 8 requisições** e que ela **não pode** rebaixar o balde abaixo da reserva de escrita do `aplicar` | ✔ a violação plantada (uma varredura sem teto de páginas) **reprova** · ✔ com uma execução ativa, `consultar_status` **recusa ou degrada dizendo**, em vez de roubar ficha de quem está criando |

### P8b.1 As três armadilhas de contagem desta fase

Não são detalhe de implementação — são o que faz alguém olhar a tela e dizer "esse número está
errado", que é como uma dash de status morre.

1. **A soma por pessoa não fecha com o denominador, e está certo assim.** Medido nas 275 em aberto:
   **20 pessoas** e **68 sem responsável** — tarefa sem responsável não entra em pessoa nenhuma, e
   tarefa com duas entra em duas. **Um quarto do denominador não tem a quem atribuir**, então o número
   de órfãs vai na tela ao lado dos gráficos, não numa nota de pé.
2. **`subtasks` muda tudo.** Num `posts-instagram` cada post tem subtarefas; incluir ou não é a
   diferença entre contar o post e contar o trabalho. Escolha **explícita e dita na tela**, nunca
   default silencioso.
3. **63 das 275 em aberto têm status de tipo `custom`, e isso é a pergunta que falta.** O `type` só
   marca `done` e `closed` como terminais, então um status customizado que na prática encerra o
   trabalho — "Publicado", "Aprovado" — conta como **em aberto**. São **23% do denominador**. A
   definição está mecanicamente precisa; se ela é *semanticamente* certa depende de quais status
   customizados os quatro spaces usam, e isso é pergunta para quem conhece o fluxo, não para medição.
   **Adiado por decisão, em 27/10/2026: o mapeamento dos `custom` fica para depois**, e até lá o tipo
   `custom` conta como em aberto. Isto **não** é dúvida pendente da 4b — é escolha, e o que a sustenta
   é a dash **listar os status de tipo `custom` que encontrou** com a contagem de cada: é o que torna o
   mapeamento posterior uma leitura de tela em vez de uma investigação.
4. **O denominador chama-se "em aberto", e o nome é a mitigação.** Tem data **e** status de tipo
   diferente de `done`/`closed`. Chamá-lo de "total" era o erro: numa tela, "total" é lido como
   *todas as tarefas*, e tarefa **sem data de vencimento é invisível** para a dash inteira (por
   pedido). Com o nome certo, o ponto cego fica dito pelo próprio rótulo. Ligar `done`, ou tirar o
   teto da janela, devolve o problema de volume do §11.1 — e nesse dia a resposta é uma fase nova
   **aqui**, com medição na frente (▲16), não mais páginas nem cache pendurado.

### P8b.2 Uma dash, e não uma por selo — a avaliação pedida

A pergunta era se o filtro pode ser interativo ou se precisa de uma dash por selo. **Uma dash,
interativa**, por três razões de mecânica:

1. **Os quatro spaces custam o mesmo que um.** `space_ids[]` é repetível numa consulta só, e cada
   tarefa volta com o `space.id` dela. Uma dash por selo **multiplicaria as requisições por quatro
   para mostrar menos**.
2. **Filtrar dentro do iframe é de graça.** O app não faz `fetch` (armadilha 3), e não precisa: o dado
   já chegou por `ontoolresult`. Clicar num chip é filtro de array.
3. **O payload cabe** — agregado é dezenas de linhas, não 571 tarefas (4b.3).

### P8b.3 O que a 4b entregou, e as três decisões que ela tomou

**Feito em 28/10/2026**, com **28 testes** novos e a dash `status` em `apps/`. O caminho é o que o
▲14 desenhou — uma varredura, recortes locais, agregado na fronteira — e três coisas que o plano
não decidia por inteiro ficaram decididas no caminho:

- **Nasceu um quinto delta, `definir_space_do_selo`.** A 4b.1 pedia que os quatro `space_padrao`
  entrassem "pela maquinaria que já existe", e os quatro deltas da fase 1 só mexem na grade — um
  delta que existisse apenas no núcleo não teria como ser chamado por ninguém. Ele é pequeno e chato
  como os outros quatro, pelo mesmo motivo, e **escreve o campo junto do `nome`** em vez de no fim do
  mapa: o `setIn` do `yaml` acrescenta no fim, e no fim do bloco de um selo ficam as quinze linhas da
  grade. Os quatro ids entraram por ele, em quatro commits legíveis.
- **A dash cobre todos os selos com `space_padrao`, não uma lista de quatro.** É a consequência de
  "ler do cadastro" levada ao pé da letra, e o `teste` aparece junto — porque ele **é** um selo deste
  cadastro. Custa zero requisição a mais (`space_ids[]` é repetível) e é o que faz a promessa do §P8b
  valer: selo novo com `space_padrao` entra na dash **sem uma linha de código nova**. Dois selos
  apontando para o mesmo space **recusam**, porque a tarefa contaria duas vezes e o `space.id` dela
  não tem como desempatar.
- **O que cruza a fronteira é um cubo `selo × pessoa`, não uma lista de tarefas.** Era a parte que a
  4b.3 e a 4b.4 pediam junto sem dizer como: "agregado" e "todo filtro é local" só fecham se o
  agregado tiver a granularidade dos filtros. Com os quatro recortes por célula, chip de selo, chip
  de pessoa e seletor de janela são contas sobre ~100 linhas — e a view **não tem `callServerTool`
  nenhum**, o que é teste. O detalhe das vinte com vencimento mais antigo é a única parte da resposta
  que fala de tarefa, e nenhum id de tarefa sai: não há o que fazer com ele sem uma ferramenta de
  escrita de tarefa, e este escopo não tem nenhuma.

E uma armadilha de contagem **nova**, que a 4b.4 achou e que não estava no §P8b.1: **o número grande
do topo não pode sair do cubo.** Somar as células dá mais que o denominador, porque tarefa com dois
responsáveis está em duas — então a manchete vem da contagem **por selo** quando não há filtro de
pessoa, e do cubo só quando há (e aí "as tarefas dela" é exatamente o que se quer). É o achado 1 do
§P8b.1 mordendo no lugar mais caro possível, que é o número que alguém lê primeiro.

A guarda da 4b.5 afirma a **soma**, e não dois números soltos: `8` de orçamento mais `7` de reserva
são os `15` de `capacidadeDoBalde(85)`. Subir o teto sem mexer na reserva é exatamente como esta dash
passaria a tomar 429 de quem está criando tarefa — e, enquanto houver execução ativa, ela **recusa
antes de gastar a primeira ficha**, com o id da execução e o que fazer no lugar (▲12).

---

## P8c. O local padrão de criação (28/10/2026)

**Fechada em 28/10/2026.** O destino era 100% argumento humano: quem aplicava `posts-instagram` no
`logos` rodava `arvore`, achava o id e colava — toda vez, cinco selos × cinco templates. Duas coisas
do repo já prometiam o contrário e não eram verdade: a tabela do §8.10 (*"destino vindo de
`space_padrao` do selo"*) e a descrição de `definir_space_do_selo`, que dizia ser "o destino padrão
de um `aplicar` sem `destino`". O buraco estava entre `core/selos/spaces.ts`, que sabia o space, e
`core/plano/destino.ts`, que só sabia a allowlist.

**O padrão é por selo × template, e não só o space.** O `space_padrao` é um space, e a lista de um
template nasce dentro de uma **pasta** — é o `--folder <ID>` que ainda está no cabeçalho de uso de
cada `templates/*.yaml`. Com só o space, `posts-instagram` e `videos-youtube` do mesmo selo cairiam
no mesmo lugar, soltos na raiz. Daí o bloco `destinos:` no selo, template → `folder:<id>`, escrito
pelo **sexto delta** no mesmo molde do quinto: um commit legível
(`selo(logos): destino de posts-instagram folder:…`), junto do cabeçalho do selo e não depois das
quinze linhas da grade, e o envio ao remoto continuando sendo da pessoa.

A ordem é **argumento → `destinos[<template>]` → `space:<space_padrao>`**, e a origem viaja com o
valor: `destino_origem` sai no `structuredContent` e no texto (`Destino conferido: folder:… (destinos
de 'logos')`). Padrão que não diz de onde veio é padrão que ninguém confere — e num `aplicar` sem
`destino` essa é a única frase que diz onde a lista nasceu.

Três decisões que a implementação tomou e que não se deduzem:

- **O argumento ganha do cadastro, e o conflito é avisado.** Recusar o conflito impediria aplicar num
  folder avulso sem antes editar o YAML; ficar calado é como um id colado do selo errado passa. Então
  o informado vale e `planejar` acrescenta `o destino informado difere do padrão de '…' em '…'`.
- ~~**A allowlist é dura para o destino digitado e AVISO para o que vem do cadastro.**~~ *(Deixou de
  se aplicar em 11/11/2026: sem allowlist não há o que ser duro nem aviso — ▲19. O texto abaixo é o
  registro do que valia.)* A assimetria é o
  ponto, e o motivo é que `planejar` não escreve nada: recusar o padrão quebraria planejar inteiro
  para quem não configurou `CLICKUP_WRITE_SCOPE` — que é o default documentado, só o space de testes
  —, e o produto deixaria de **ler** um plano do `logos` por causa de um destino que ninguém pediu
  naquela chamada. Quem recusa é o `aplicar`; o aviso é o que mantém o ponto da 3a.5, que era
  descobrir cedo.
- **O destino continua fora do `plan_hash`.** O hash é do *plano*, não do *lugar*, e metê-lo ali
  invalidaria todo hash emitido para ganhar pouco: o `aplicar` já exige `confirmar: true` e agora
  **ecoa o destino e a origem**. Está escrito no cabeçalho de `core/selos/destinos.ts` para não ser
  "consertado" na próxima passada.

`conferir_selos` ganhou a quarta deriva: destino cadastrado para template que não existe mais. Ela
precisa ser dita porque **não dá erro** — a resolução cai para o `space_padrao`, e a lista nasce na
raiz do space em vez da pasta: o lugar errado parecendo o certo. A conferência só lê `templates/`
quando há algum destino cadastrado, porque a deriva do cadastro não pode morrer por causa de um
diretório de templates ausente.

**21 testes** em `tests/destino-padrao.test.ts`. Uma asserção pré-existente foi re-calibrada com o
motivo escrito: o teto de resposta do `limite: 999` em `tests/custo.test.ts` passou de `teto/4` para
`teto/3`, porque o `destino`, o `destino_origem` e o aviso de allowlist somam ~270 caracteres numa
folga que já era de 1,5%. O caminho que **toda** chamada paga não mudou de faixa: segue num sexto do
teto, 20 263 de 80 000 medidos.

---

## P8d. O gráfico que virava JSON ao reabrir a conversa (28/10/2026)

**Consertado em 28/10/2026, a partir de relato de uso.** Ao fechar o Claude e reabrir a conversa, as
dashes da 4.2 e da 4b paravam de desenhar e mostravam o JSON do dado no lugar da tela. O sintoma
aponta para o desenho e a causa está no dado: **o host remonta o iframe e reencaminha o resultado da
chamada antiga sem o `structuredContent`** — o que ele guardou foi o texto. A view achava
`estruturado() === undefined`, caía no `mostrarErro` e **imprimia o texto cru**, que é o próprio
estruturado serializado. Ou seja: o JSON na tela era a nossa mensagem de erro funcionando como
projetada, para uma condição que ninguém tinha previsto.

A recuperação mora num lugar só — `estruturado()` desserializa o texto quando o estruturado falta — e
é legítima **porque** o texto deste caminho é o estruturado serializado, medição que já estava no
`texto()` da ponte desde 27/10. Desfaz um `JSON.stringify` do host; não interpreta prosa. `isError`,
prosa, array, escalar e texto truncado seguem voltando `undefined`, para falha continuar aparecendo
como falha. **A regra da 4.1 não mudou**: a view nunca monta tela a partir de texto, e quem recupera
é a ponte, uma vez, para as três views.

A parte pura saiu da `ponte.ts` para `apps/comum/resultado.ts` por restrição de tipo e não por
gosto: a ponte toca DOM, DOM existe só no `apps/tsconfig.json`, e o teste da raiz roda no projeto sem
`lib: dom`. Separada, ela é testável — **6 casos** em `tests/ponte-de-app.test.ts`, com o defeito
pregado. Nenhuma view mudou de import, porque a ponte reexporta.

**E o que não se conserta daqui, com o jeito de distinguir.** Se o host não remontar o iframe, não há
saída pelo servidor: o `_meta.ui.resourceUri` mora na definição da ferramenta e é resolvido ao vivo,
o `ext-apps` 2.0.3 não tem lado de resultado para ele (`McpUiAppToolConfig` só existe na config da
ferramenta), e o protocolo não tem nenhum método de estado persistido — a lista é `ui/initialize`,
`ui/message`, `ui/notifications/*` e `ui/update-model-context`. Para saber em qual caso se está,
reabrir uma conversa que tenha o **andaime**: tabela na tela é iframe remontado, e aí este conserto
basta; JSON cru é iframe que não nasceu, e isso é bug de host para relatar. É o terceiro uso que a
ferramenta de diagnóstico da 4.1 paga sozinha.

Se um dia o andaime disser que o iframe nasce mas o reencaminhamento não vem **nenhum**, a segunda
camada já está desenhada e não foi feita: a view recomputa no `connect` por `callServerTool`, com os
argumentos que chegam por `ui/notifications/tool-input`. Para o `plano` custa **zero** requisição ao
ClickUp — `planejar` é cálculo local (§3.3) — e para o `status` custa requisição de verdade, então
ali seria botão, nunca automático.

---

## P8e. Fase 4c — Tarefa sem template (**▲17**)

**FECHADA em 29/10/2026**, as oito tarefas, **com fim a fim real no workspace** (§P8e.4). **Emenda o
§15 do escopo**, e o ▲17 é a justificativa inteira — não começar sem lê-lo. Entrega: criar **mãe + filhas numa lista que já existe**, com
responsáveis vindos da grade do selo, descrição na mãe e vencimento em cada nível, com
`status_execucao` e `retomar_execucao` funcionando como em qualquer outra execução.

A mecânica de mãe/filha **já existia completa** — `TarefaDoPlano.subtasks`, o `corpo['parent']` do
`aplicar`, o `node_id` posicional, a reconciliação por `(parent, nome)`. O que faltava era a
**entrada**. Daí a fase ser sobre portas e não sobre criação de tarefa.

**As cinco decisões tomadas antes de escrever**, que são as que mudaram o código:

| Decisão | O que vale |
|---|---|
| **Vencimento da mãe, quando não dito** | É o **mais tardio** dos descendentes, em qualquer nível. A mãe vence quando a última filha vence |
| **Formas de data aceitas** | `dd/mm/aaaa`, `dd/mm` (sem ano → próxima ocorrência **futura**), `nesta <dia>`, `próxima <dia>`, `hoje`, `amanhã`, `em N dias` — **mais `AAAA-MM-DD`**, que não estava no pedido: o mesmo servidor já exige ISO em `start`, e recusar ISO numa ferramenta ao lado seria armadilha. O que não casa com nenhuma é recusa **listando as formas** |
| **"Hoje" das expressões** | `hojeEmSaoPaulo()`, por `Intl`, **nova e só para isto**. O `hoje()` — `{{today}}`, `start` implícito, os 21 goldens — fica intocado, porque mexer nele é mexer na paridade |
| **Circularidade** | Filha com `vence_em_dias` cuja mãe não tem vencimento próprio é **recusa**, com a frase nomeando as duas tarefas. Sem precedência silenciosa, como `vence_em` + `vence_em_dias` juntos |
| **Procedência da execução avulsa** | Coluna nova `espec` em `execucoes`, pela **primeira migração do repo** — e com ela o aplicador de alterações, que não existia |

**A entrada**, e a precedência de atribuição: `responsaveis` explícito → grade do selo por "contém" →
**sem responsável, e o plano lista quem ficou assim**. A armadilha 2 vale igual aqui, e a mitigação é
a mesma do §4.3 — a linha que casou aparece por tarefa, antes de escrever.

**E escrever são duas chamadas**, com o contrato do `aplicar`: `confirmar` obrigatório no
`inputSchema`, e `confirmar: true` exigindo o `plan_hash` do planejamento que alguém leu. O ▲17
registra por que o "atalho de uma chamada" da issue foi desfeito.

| # | Tarefa | Pronto quando |
|---|---|---|
| 4c.1 ✔ | As expressões de data em `core/template/datas.ts`: `hojeEmSaoPaulo()` por `Intl`, e `lerExpressaoDeData(texto, hoje)` com as sete formas. Puras — **`hoje` entra como argumento** | ✔ `tests/datas-avulsas.test.ts` cobre cada forma com `hoje` injetado, num `hoje` que é **quarta-feira** de propósito (é o único dia em que `nesta` e `próxima` diferem para os sete e em que `nesta segunda` cai no passado) · ✔ a recusa **lista as formas aceitas** · ✔ `tests/fuso.test.ts` ganhou o par completo, em processo filho com dois fusos **26 h distantes**: o dia do processo muda com o fuso, o de São Paulo não |
| 4c.2 ✔ | `descricao`, `vence_em`, `vence_em_dias` e `responsaveis` como chaves especiais do `corpoDaTarefa`, e a recursão passando a ir nas **duas direções** | ✔ os **21 golden files não mudaram um byte** · ✔ os `due_date` saem em **meio-dia local** · ✔ misturar as duas semânticas de vencimento na mesma tarefa é recusa · ✔ a derivação de baixo para cima é **estrutural**: só vale onde alguma descendente usa as chaves do avulso, e não "por acaso, porque nenhum template de hoje cai nela" |
| 4c.3 ✔ | `list:<id>` como terceiro tipo de destino, **literal na allowlist** — `space:X` liberado **não** autoriza `list:Y` dentro de `X` | ✔ um teste com destino `list:<id>` **não emite** `POST /{tipo}/{id}/list` nem o `PUT` de statuses, e o `listaId` é o do destino · ✔ outro recusa `list:Y` com só `space:X` liberado, com a frase que diz o que está liberado · ✔ custo e `enumerarNos` vão a zero nas duas linhas — sem isso toda execução avulsa ficaria permanentemente "faltando 2" |
| 4c.4 ✔ | `core/plano/avulso.ts`: a espec efêmera → `Template`, e `montarPlano` virando união de `template: string` **ou** `espec: Template`, **sem duplicar a sequência** que o cabeçalho do `montar.ts` defende | ✔ **o `plan_hash` do mesmo conjunto de tarefas é idêntico** por template de arquivo e por espec efêmera — é a asserção que prova que a espec entrou no caminho que existe, em vez de ao lado dele · ✔ `check:core` verde: nada de protocolo nem de env no núcleo · ✔ o `sha` da espec não muda com a ordem em que o pedido foi escrito |
| 4c.5 ✔ | A **primeira migração do repo**: coluna `espec` no `schema.sql`, `schema/alteracoes/2026-10-29-execucoes-espec.sql`, e `aplicarAlteracoes(db, {bancoNovo})` com a tabela de controle `alteracoes_aplicadas` — no `schema.sql` e append-only por gatilho, como as outras de registro | ✔ um banco **sem** a coluna ganha a coluna **e o gatilho refeito**, e rodar duas vezes não falha · ✔ banco **novo marca sem executar**: o `schema.sql` já traz o estado final, e é isso que permite o aplicador não tolerar erro nenhum · ✔ `DELETE` em `alteracoes_aplicadas` aborta — `chamadas` continua sendo a única tabela sem o gatilho (§9.3) · ✔ o banco de teste continua abrindo com os pragmas de produção menos `synchronous` |
| 4c.6 ✔ | A ferramenta `planejar_avulso`, com `SAIDA_*` em `snake_case` e `comoTexto`; e a **máquina de execução extraída** de `aplicar()` para `executarPlano()`, chamada pelas duas | ✔ `tests/contrato-de-saida.test.ts` ganhou a linha dela (sem `confirmar`, que não escreve) e passa — o `additionalProperties: false` descarta a resposta inteira se faltar campo · ✔ o texto traz, **sem app nenhum** (§3.4), mãe, filhas, responsável por filha, a linha do selo que casou em cada uma, as que ficaram sem responsável, o vencimento de cada e o custo |
| 4c.7 ✔ | O contrato de escrita, **igual ao do `aplicar`** (revisto em 29/10/2026, ver o ▲17): `confirmar` obrigatório no `inputSchema` e `confirmar: true` exigindo o `plan_hash`. E a descrição do `aplicar` corrigida para "uma das **duas** ferramentas que escrevem" | ✔ `confirmar: true` **sem** `plan_hash` é recusa, com a frase que fala de revisão pulada, e **nenhum POST sai** antes dela · ✔ um teste cria mãe + 4 filhas pelas duas chamadas e `status_execucao` enxerga a execução, com `template = '(avulso)'` e as previstas remontadas **da espec** · ✔ outro mata no meio e **retoma sem duplicar**, como a 3b.5 fez com `posts-instagram`: a filha incerta é reconciliada pela leitura da lista e **não** recriada · ✔ toda criação da suíte passa por uma função de **duas chamadas**, que é como o teste afirma que o caminho curto não existe mais |
| 4c.8 ✔ | O registro aqui, no `§P2` e no `§13`, e a convivência das duas semânticas de vencimento no `CLAUDE.md` | ✔ este bloco, o ▲17, a linha do §13 e a entrada em "o que parece dívida e é decisão" |
| 4c.9 ✔ | A **dash `avulso`** (29/10/2026, de pedido de produto depois do fim a fim): a tarefa esquematizada em iframe, como a do `planejar` faz com template. View **própria**, não a do `plano` reaproveitada | ✔ a árvore mãe → filhas com o vencimento de cada, a **marca de "derivado"** no vencimento que a mãe herdou da última filha, a linha do selo por tarefa e as sem responsável em bloco próprio · ✔ botão de **dois toques** que cria com o `plan_hash` da tela · ✔ a resposta ecoa o **pedido resolvido**, e um teste prova que reenviá-lo dá o **mesmo `plan_hash`** — sem isso o botão recusaria a si mesmo · ✔ `tests/apps.test.ts` confere a lista nas duas direções e lê o **HTML construído**: arquivo único, zero origem externa (armadilha 3) |

### P8e.1 Os três lugares em que esta fase quase quebrou o que existia

Nenhum é hipotético: os três apareceram rodando a suíte, e valem porque são o modo como uma
capacidade nova estraga uma antiga.

1. **A derivação de vencimento de baixo para cima sobrescreveu o `due_in_days`.** A primeira versão
   punha o `due_date` da mãe como o máximo das filhas sempre que a mãe não declarava `vence_em` — e
   `Desenvolvimento`, do `sprint`, declara `due_in_days: 12`. A paridade reprovou com **um dia de
   diferença**, que é exatamente o tipo de erro que se atribui a fuso. O conserto é duplo: a
   derivação só age quando o `corpo` ainda **não tem** `due_date`, e só quando alguma descendente usa
   as chaves do avulso. A segunda condição não é redundante — é o que torna a proteção estrutural, em
   vez de depender de nenhum template de hoje cair no caso.
2. **A reconciliação de incertos devolveria `0` em silêncio.** Ela tirava o id da lista de
   `registro.idJaCriado(NO_DA_LISTA)`, e numa execução avulsa esse nó **não existe**. O sintoma seria
   o pior possível: a retomada "funcionando", sem reconciliar nada, e recriando a tarefa incerta —
   duplicata, que é precisamente o que a 3b.5 existe para evitar.
3. **`espec` precisava entrar no gatilho de UPDATE restrito, e `CREATE TRIGGER IF NOT EXISTS` não
   substitui gatilho que já existe.** Num banco antigo o gatilho continuaria sem ela, e a coluna que
   a procedência **afirma** seria a única reescrevível. Daí o `DROP TRIGGER` dentro da migração.

### P8e.2 O golden file que esta fase **não** criou, e por quê

O plano da issue pedia "um golden novo com `description`". Ele não existe, e a decisão é deliberada:
os 21 golden files são o `--dry-run` do **`cucli`**, gerados antes de existir uma linha de TypeScript,
e `tests/golden/README.md` registra o comando exato que os gera. O Python **não tem** `descricao`,
`vence_em` nem `vence_em_dias` — não há de onde gerar um golden para elas. Um 22º arquivo seria o
TypeScript comparado contra si mesmo, com o nome e a autoridade de uma especificação de porte: é
pior que não ter.

O que cobre essas chaves são testes comuns — `tests/plano-avulso.test.ts` e
`tests/avulso-tool.test.ts` —, e o que os 21 goldens garantem aqui é o **avesso**: que nada disto
mexeu no porte. Essa garantia é `tests/paridade.test.ts` passando com os arquivos byte-idênticos, e
é a garantia que importava.

### P8e.3 O que a revisão achou depois, e o que mudou por causa dela

Quatro achados sobreviveram à revisão do diff, e nenhum era cosmético. Valem registrados porque três
deles são armadilhas **montadas para a próxima pessoa**, não defeitos ativos.

1. **`planejar` imprimia custo que `aplicar` não ia gastar.** `parsearDestino` passou a aceitar
   `list:`, então `planejar { template, destino: 'list:901…' }` virou chamada válida — e o
   `custoDoPlano(plano)` de `tools/templates.ts` não recebia o terceiro argumento. Saía 1 ou 2
   requisições acima, que é o modo de falha do ▲6: a barra trava perto do fim. Veio com um segundo
   conserto que o achado não pediu e que é o mais importante dos dois: o plano **avisa** que os status
   do template não serão aplicados numa lista que já existe. Calado, o campo `statuses: 7` prometia o
   que a execução não faz.
2. **A tolerância a `duplicate column name` era uma armadilha para a segunda migração.** O `db.exec`
   aborta no primeiro statement que falha, então num banco novo o `ALTER TABLE` estourava e o
   `DROP`/`CREATE TRIGGER` do mesmo arquivo **não rodava** — com a linha gravada como aplicada. Era
   exatamente o que o comentário do próprio aplicador prometia evitar. O conserto foi pela raiz:
   `abrirBanco` pergunta **antes do `aplicarSchema`** se a tabela `execucoes` existe, e banco novo
   **marca a alteração sem executar**. Com isso o aplicador não tolera erro nenhum, e meia migração
   deixou de ser possível.
3. **`alteracoes_aplicadas` nascia num `CREATE TABLE` inline no `db.ts`**, o que dava ao schema duas
   fontes e tornava falsa a frase do `schema.sql` que diz que `chamadas` é a única tabela sem gatilho
   de `DELETE` — e um `DELETE` ali faria toda alteração rodar de novo. Foi para o `schema.sql`, com
   `_sem_delete`, `_sem_update` e o `CHECK ... GLOB` que as outras colunas de data têm.
4. **O `start` não entrava na procedência do avulso.** As datas da espec já são ISO absoluto, então
   parecia desnecessário — mas o `buildPlan` injeta `{{today}}`, `{{mes}}` e `{{start}}` como
   embutidas e renderiza o nome e a descrição. Um pedido cujo texto trouxesse `{{today}}` remontaria
   diferente no dia seguinte, o hash não bateria, e `retomar_execucao` recusaria **para sempre** com
   "o plano não é mais o mesmo", acusando o template. É o mesmo defeito que o `aplicar` já tinha
   tido, com o mesmo conserto — e agora com o teste que o prega, conferido reprovando sem a linha.

O quinto achado foi `pnpm lint` reprovando por formatação (`oxfmt --check`), e vale dizer **como ele
passou batido**: a conferência tinha sido `pnpm lint | grep -cE " error "`, que devolve `0` porque o
`oxfmt` não escreve a palavra "error" — lê-lo como verde é confundir "nenhuma linha com aquele texto"
com "comando passou". O que decide é o **código de saída**, e o CI usa ele.

### P8e.4 O fim a fim real, em 29/10/2026 — e o que ele mediu

**Feito por um agente num host de verdade**, contra o workspace real: uma tarefa com descrição e
vencimento relativo, numa lista que já existe (`Teste Lucas > CAMPANHAS > Box do Mês - Teste`). É o
item de verificação que faltava, e é o que a 3b.8 ensinou a não dispensar — cliente falso devolve
`{id}` para tudo e esconde defeito de forma de resposta.

O registro local é a fonte dos números abaixo (`chamadas` e `execucoes`), não o relato:

| O que | Medido |
|---|---|
| Execuções | **#15 e #16**, as duas `template = '(avulso)'`, `selo = '(sem selo)'`, destino `list:1600450000001166`, status `concluida` |
| Requisições | **1 por execução** |
| `espec` | preenchida nas duas — a procedência de uma execução sem arquivo |
| Chamadas | `planejar_avulso` às 15:51:59 e às 15:52:06, **as duas `ok`** |

**A medição que mais vale é o `1`.** Uma requisição por execução significa: nenhuma criação de lista,
nenhum `PUT` de status, uma tarefa. Pelo mesmo caminho com `space:<id>` teriam sido três no mínimo. É
o destino `list:<id>` da 4c.3 funcionando contra a API de verdade, e não contra o cliente falso.

**E a falha que o host contou não foi defeito: foi o contrato novo.** O relato diz "3 usos, 1 falha",
e `chamadas` tem as duas chamadas de `planejar_avulso` **ambas `ok`** — a falha não está lá. Ela foi
a primeira tentativa do agente, sem `confirmar`, recusada pela validação do `inputSchema` com
`Input validation error: confirmar: Tipo inválido, esperado boolean, recebido undefined`. O agente
então fez em duas etapas, como o contrato pede. Reproduzido num banco temporário para confirmar.

Também vale o que **não** aconteceu: o responsável pedido era "Lucas Campos Ferreira", que não existe
no workspace. `resolverUsuarios` recusa esse nome (o `\b` do `padraoDeNome` não casa um sobrenome do
meio que não está lá), com a frase agregada que diz qual nome falhou — e é por isso que o agente
conseguiu corrigir sozinho em vez de atribuir para a pessoa errada. O §4.2 em funcionamento: id é
autoridade, nome é o que se resolve uma vez.

### P8e.5 O que o fim a fim revelou, e não está consertado

Duas coisas, nenhuma delas defeito da 4c, e as duas registradas aqui porque é onde alguém vai
procurar.

1. **Recusa pelo `inputSchema` não entra em `chamadas`.** A validação acontece na SDK, **antes** do
   handler — então o `registrarChamada` do `responder()` nunca roda, e o histórico de uso perde a
   linha. Medido: uma chamada sem `confirmar` não aparece; uma com `confirmar: true` e sem
   `plan_hash` (recusada **dentro** do handler) aparece como `FALHA`. O ponto cego existia desde
   sempre e **cresceu** com o `confirmar` obrigatório, que move uma recusa comum para o lado de fora.
   Não se conserta mudando o schema de volta: o campo obrigatório é a decisão, e trocar a
   completude do log pela do contrato seria o lado errado da troca. Conserto possível, se um dia
   incomodar, é um ponto de entrada acima do `responder()` — e ele depende do que a SDK expõe.
2. ~~**`planejar_avulso` não devolve iframe.**~~ **Resolvido no mesmo dia, pela 4c.9**: a corrida não
   mostrou iframe porque a ferramenta era registrada por `servidor.registerTool`, sem `_meta.ui`. O
   que estava certo no raciocínio era só a metade: a dash `plano` da 4.2 lê o `SAIDA_PLANEJAR` do
   template e **não** serve para o avulso — pendurar a mesma view nas duas faria a tela montar a
   partir de campo que não existe. A conclusão errada foi "então não tem view". Tem: a **`avulso`**,
   própria, com a linguagem visual da do `plano` e os campos que o avulso de fato tem. O texto segue
   completo (§3.4) para quem não renderiza app — é contrato, não queda.

### P8e.6 O segundo uso real: o modelo confirmou sozinho (29/10/2026)

**Relatado de uso, e consertado no mesmo dia.** Com a dash da 4c.9 no ar, um pedido real
("crie a tarefa X com subtarefas Copy e Web…") fez a dash aparecer **duas vezes** na conversa: a
primeira com o plano, a segunda já com a tarefa criada. O modelo tinha chamado a ferramenta duas
vezes — planejou e confirmou — e **a pessoa nunca apertou o botão**.

**A causa estava no texto da resposta, e era uma instrução minha.** Ele dizia, literalmente, "Para
CRIAR, repita esta chamada com `confirmar: true` e este `plan_hash`". O modelo leu e fez. É o §3.6
funcionando ao contrário: nome e descrição de ferramenta são prosa **porque é o que o modelo lê para
decidir** — e aqui a prosa mandava exatamente o que não se queria.

O conserto é prosa, em três lugares, e a frase é uma só em três formas:

- **o texto da resposta** passou a dizer `NÃO repita esta chamada por conta própria`, que a dash tem
  o botão, e que a criação é da pessoa;
- **a descrição da ferramenta** passou a abrir com `CHAME COM confirmar: false E PARE`;
- **a descrição do argumento `confirmar`** passou a dizer `Use false` e que o `true` é do botão.

E o caminho de quem **não** renderiza dash (o Claude Code, por exemplo) continua escrito, com o
"pergunte" antes do "repita": é o único host em que o modelo confirma, e ali ele tem de perguntar
primeiro. Por isso o `confirmar: true` não foi proibido — proibi-lo tiraria a ferramenta do host sem
app, e é o host em que mais gente trabalha neste repo.

**E o que NÃO se consegue daqui, que é a parte honesta.** Não há como o servidor saber se um
`tools/call` veio do botão da dash ou do modelo: o host repassa a chamada do iframe como um
`tools/call` comum (`AppBridge.oncalltool` → `tools/call` no servidor), e o protocolo não carrega
marca de origem. Um segredo por plano também não resolve, porque o modelo lê o mesmo
`structuredContent` que a dash lê. Então a garantia aqui é **prosa mais teste**, não tipo: a guarda é
`tests/avulso-tool.test.ts`, que afirma que o texto manda esperar a pessoa e **não** contém
`repita esta chamada com`. Frase que decide comportamento e não tem compilador precisa de teste, e
esta tem.

---

## P8f. Fase 4d — Cobrar tarefa vencida (**▲18**)

**FECHADA em 30/10/2026**, as oito tarefas, **sem o ensaio real** — que é humano e está no §P8f.3.
**Emenda o §11 outra vez**, e o ▲18 é a justificativa inteira: a 4b autorizou **ler** estado de
tarefa, e esta fase é a primeira coisa deste produto que **age sobre o que leu**.

Entrega: `planejar_cobranca` lista as tarefas vencidas **com responsável** de um recorte, com selo,
lista, há quantos dias cada uma venceu e quem seria mencionado; `cobrar` publica, em cada uma, um
comentário `@nome, essa tarefa já foi concluída?`.

O lado de leitura **já existia quase inteiro**: `varrerTarefas` (4b.2) devolve, numa varredura, as
tarefas em aberto com `space.id`, `due_date`, o tipo do status filtrado **na origem** e os
responsáveis com id **e** `username`. O trabalho real foi o lado de escrita, não cobrar duas vezes, e
o teto. Daí a fase ser sobre teto e recusa, e não sobre comentário.

**As sete decisões tomadas antes de escrever**, que são as que mudaram o código:

| Decisão | O que vale |
|---|---|
| **Teto de 1 cobrança por tarefa** | Cobra uma vez e **nunca mais**. Isso **mata o `silencio_dias`** do desenho da issue: sem "quando recobrar", a deduplicação é um `EXISTS` por `task_id`, sem nenhuma conta de dia local |
| **`incerto` consome o teto** | Junto com `ok`. Comentário que talvez saiu é pergunta que talvez chegou, e repetir é o dano que a ferramenta existe para não causar. Só `erro` de 4xx (que não postou nada) não consome |
| **O corte padrão é 0** (revisto em 30/10/2026) | `corte: N` é "vencida há **mais** de N dias", estrito — então 0 quer dizer "tudo o que já venceu, e o que vence hoje não". Era 15, e a **primeira rodada real devolveu 0 candidatas** numa lista com seis tarefas atrasadas. Ver o ▲18 |
| **A entrada é `destino` OU `selo`, exatamente um** | `space`/`folder` varrem tudo dentro; `list` cobra **só** as tarefas daquela lista; `selo` resolve pelo `space_padrao` do cadastro (4b.1). Nenhum dos dois é **recusa**, e os dois juntos também |
| ~~**A allowlist é a que já existe**~~ *(retirada em 11/11/2026, ▲19; `cobrar` passa só por `parsearDestino`)* | Com `destino` na entrada, `exigirDestinoPermitido` serve como está, com o casamento literal da 4c. A decisão 5 da issue — inventar uma regra "exige o space da tarefa" — ficou **descartada** |
| **O corpo são blocos `tag`, sem `comment_text` e sem `assignee`** | Revisto em 30/10/2026: a medição havia escolhido a variante `advanced`, e a primeira cobrança real mostrou a marcação da pessoa saindo errada no ClickUp. A `tag` cobra o preço de não devolver o id (a conferência passa a ser por texto) e de inverter o `comment_text`. Até o ensaio real, a resposta diz "menção postada, notificação **não** conferida" |
| **Pessoa sem `username` não é mencionada** (achado da revisão do PR #25) | A `tag` marca por **texto**, e o `nome` de um responsável cai em `id 101` quando a API não traz `username`: `@id 101, essa tarefa já foi concluída?` é comentário publicado — irreversível — que não marca ninguém. O tipo `Mencionavel` é o que o compilador cobra, e a tarefa em que **ninguém** é mencionável aparece como **pulada**, com o motivo |
| **Sem app nesta fase** | O `comoTexto` é o contrato (§3.4). View é por forma de saída, e a lição da 4c é que o **botão** é o que puxa a view — uma prévia que ninguém confirma pelo iframe não paga uma view nova |

**E uma correção ao desenho da issue, que tirou trabalho:** a tarefa 2 pedia uma **migração** para a
tabela `cobrancas`, e ela **não era necessária**. `aplicarSchema` roda o `schema.sql` inteiro em
**toda** abertura e o arquivo é todo `CREATE TABLE IF NOT EXISTS` / `CREATE TRIGGER IF NOT EXISTS`:
tabela **nova** e gatilho **novo** alcançam banco que já existe sozinhos. O que não alcança é **coluna
nova em tabela que já existe** (foi o caso do `espec` na 4c) e **gatilho que muda**. Então `cobrancas`
entra só no `schema.sql`, e `schema/alteracoes/` continua com um arquivo só.

| # | Tarefa | Pronto quando |
|---|---|---|
| 4d.0 ✔ | A medição da menção, **antes da primeira linha de código** — cinco variantes contra a API real, no `~/medir-mencao.mjs`, fora do repo de propósito | ✔ está no comentário da issue #23 (29/10/2026), com o corpo do `GET` colado: `advanced` é a única das cinco que passa nos três critérios · ✔ três perguntas ficaram **em aberto**, e cada uma tem o lado seguro escolhido no código (§P8f.1) |
| 4d.1 ✔ | `core/clickup/cobranca.ts`: `selecionarVencidas` e `hashDaCobranca`, **puras**. `inicioDoDiaLocal` virou público | ✔ `tests/cobranca.test.ts` com relógio fixo: o limite é **estrito** nos dois lados, e **não depende da hora** em que a ferramenta rodou · ✔ sem responsável fora, duas pessoas em **uma** linha, subtarefa fora por padrão, ordem pela mais atrasada · ✔ o caso do fuso num processo filho, no molde do `tests/fuso.test.ts`: a tarefa da borda muda de lado fora de São Paulo |
| 4d.2 ✔ | O recorte: `destino`/`selo` na borda, e `projectIds`/`listIds` na varredura | ✔ `list:X` **não** cobra tarefa de outra lista do mesmo space — e o teste usa um cliente que **ignora** o filtro de servidor, que é o pior caso da 4d.0 · ✔ `{}` recusa listando os selos; `{destino, selo}` recusa · ✔ o recorte vai **também** na query, e um `list:` não manda `space_ids[]` |
| 4d.3 ✔ | A janela de leitura é `corte` **mais** o mês do ▲14, com `janela_dias` para alargar; acima do teto de páginas, a recusa do ▲16 citando o recorte **pedido** | ✔ o padrão 0 cobra o que venceu **ontem** e não o que vence **hoje**, e `corte: 15` cobra de 16 dias em diante — os dois com caso · ✔ `corte: 30` com um cliente que **respeita** `due_date_gt` devolve a tarefa: a fórmula `max(30, corte)` da primeira versão punha o piso da leitura no corte da seleção e dava **zero candidatas** de `corte: 30` para cima (achado da revisão do PR #25) · ✔ janela menor ou igual ao corte é **recusa**, não zero em silêncio · ✔ `corte` acima de 90 recusa mandando para a dash de status · ✔ acervo de 8 páginas recusa, a frase cita `space:<id>` em vez de "menos spaces", conta o recorte **de verdade** (`1 lista(s)`, nunca "0 space(s)") e manda estreitar a **janela** |
| 4d.4 ✔ | `core/clickup/comentarios.ts`: `corpoDaCobranca`, `postarComentario` e `mencaoEcoada` | ✔ o corpo são blocos `tag`, e o **id da pessoa não vai nele** — tem teste dizendo isso, porque é a consequência da variante · ✔ o corpo enviado **não tem `comment_text`** nem `assignee` · ✔ duas pessoas são dois blocos no **mesmo** comentário · ✔ 5xx no `POST` é tentado **uma** vez e fica `incerto`; 4xx é `erro` · ✔ a variante `tag` (menção sem a pessoa dentro) é gravada como **não resolvida** |
| 4d.5 ✔ | A tabela `cobrancas` no `schema.sql`, append-only pelos dois gatilhos | ✔ `UPDATE` e `DELETE` abortam · ✔ `STRICT`, `CHECK` e `GLOB` com caso cada: estado, data, dias, e o booleano anulável da menção · ✔ `registrarCobranca`/`jaCobrada` em `core/registro.ts`, e `inserirCobranca` em `tests/ajuda.ts` |
| 4d.6 ✔ | `planejar_cobranca` + `cobrar` em `mcp/tools/cobranca.ts` | ✔ `tests/contrato-de-saida.test.ts` verde com `planejar_cobranca` em `LEITURAS` · ✔ o `comoTexto` traz tudo **sem app nenhum**: por tarefa o selo, a lista, os dias vencida e quem vai ser mencionado; o total; o custo antes de qualquer ficha; e o que a menção fez · ✔ a frase `NÃO repita esta chamada por conta própria` **com teste afirmando a frase** |
| 4d.7 ✔ | `max_cobrancas` como teto duro, e o custo na prévia | ✔ acima do teto é **recusa** que diz quantas casaram e como estreitar — inclusive o `max_cobrancas: <n>` explícito · ✔ a prévia não gasta ficha de escrita, e o teste afirma que **nenhum** `POST` sai |
| 4d.8 ✔ | O registro nos documentos, e a exclusão do rascunho da fase | ✔ ▲18 no §P2, esta seção, as linhas do §13, §10.1, §15 e §P9 · ✔ o `aplicar` passou a dizer "uma das **três**" que escrevem, na descrição que o modelo lê · ✔ o `temp-fase-4d-cobranca.md` não existe mais |

**60 testes** em dois arquivos novos (`tests/cobranca.test.ts` e `tests/cobranca-tool.test.ts`), mais
duas asserções em `tests/schema.test.ts` e a linha de `planejar_cobranca` no contrato de saída.
Nenhuma dependência nova, nenhum golden file tocado — esta fase não chega perto do motor de plano.

### P8f.1 O que a medição não respondeu, e o lado seguro escolhido

Três perguntas ficaram em aberto na 4d.0, e **nenhuma delas podia ser respondida sem o workspace**.
Cada uma tem, no código, o lado que erra para o lado de não mentir:

1. **Se a notificação chega.** A rodada de 29/10 mencionou a **própria** pessoa do token, e o ClickUp
   não notifica ninguém dos próprios atos. O corpo vai **só com os blocos**, e a resposta diz
   `menção postada, notificação NÃO conferida`. O `assignee` — único caminho documentado que
   notifica — esteve dentro por algumas horas em 30/10 e saiu com a troca para a variante `tag`: é
   campo **não medido** junto com os blocos, e a lição 3 da medição é que misturar campos aqui não é
   neutro. Ele volta **se** o ensaio real mostrar que a menção sozinha não notifica, e volta medido.
2. **Se o `POST` ecoa os blocos.** A medição conferiu pelo `GET`. O código lê o eco da resposta do
   `POST` **quando ele vier** (é de graça) e, quando não vier, deixa `mencao_resolvida` em `NULL` —
   que é "não conferido", diferente de `0`, que é a menção tendo virado texto. Conferir de verdade
   custa uma requisição por tarefa, e é o que `conferir_no_clickup: true` compra.
3. **Se `GET /team/{id}/task` aceita `project_ids[]` e `list_ids[]`.** Eles vão na query **e** são
   conferidos localmente, sobre o `list.id`/`folder.id` que já vêm na mesma resposta e antes eram
   descartados. A redundância custa zero requisição e torna a resposta certa nos **dois** casos: se o
   endpoint filtra, economiza página; se ignora, o filtro local garante que `list:X` não cobra tarefa
   de outra lista. O que muda entre os dois casos é só quantas páginas foram lidas, e isso a resposta
   diz.

### P8f.2 Os dois limites escritos e não consertados

**O registro é local.** Cobrança feita por um humano na mão, ou de outro clone deste repo, não
aparece em `cobrancas` — o banco é local, e o cadastro só é comum depois do `git pull` (B1). A
resposta diz isso em palavras, e `conferir_no_clickup: true` é o que compra a verificação, a uma
requisição por candidata (`GET /task/{id}/comment`, sem endpoint em lote). Por isso não é o padrão.

**Duas chamadas de `cobrar` ao mesmo tempo correm.** As duas leem o registro vazio e as duas postam.
`recusarSeHaExecucaoAtiva` não cobre isto: cobrança não abre linha em `execucoes`, logo não há trava,
e a trava do §8.6 pede um `execucao_id`. O que limita o dano é `max_cobrancas`, e a duplicata fica
**visível** em `cobrancas` — o que não dá para consertar com o schema de hoje é a pessoa receber duas
vezes a mesma pergunta.

### P8f.3 A primeira rodada real, e o que ela corrigiu (30/10/2026)

A fase fechou com a suíte verde e **sem** um comentário publicado. A primeira rodada de verdade, numa
lista liberada na allowlist, não publicou nada **e foi útil**: com o corte padrão em 15 dias, as seis
tarefas da lista deram **0 candidatas** — nenhuma estava vencida há mais de 15 dias com responsável.
Nenhuma notificação saiu, e o relato foi "o `cobrar` não tem nada para publicar".

**A rodada corrigiu duas coisas.** A primeira foi o padrão, não o mecanismo: `corte` passou de 15
para 0, pelo raciocínio do ▲18. A segunda veio da marcação não sair correta no ClickUp — a variante do
bloco de menção passou de `advanced` para `tag`, contra a escolha da medição e pelo que se viu na
tela, e o `assignee` que havia entrado nesse meio-tempo saiu de novo. Os dois custos da `tag` estão
escritos no ▲18 e no cabeçalho de `comentarios.ts`, e o ensaio real agora tem uma pergunta a mais: se
a `tag` marca a pessoa **e** notifica. O
que a rodada provou, de passagem, é que os caminhos de leitura, recorte, allowlist e prévia funcionam
contra a API real, a 1 requisição de varredura — e que a prévia sendo o padrão é o que transformou um
padrão mal calibrado em uma conversa, em vez de em dezenas de notificações.

### P8f.4 A revisão do PR #25, e os sete consertos (30/10/2026)

A revisão achou **um crítico** e seis menores, todos de borda e nenhum de desenho. O crítico é o que
vale registrar: a janela da varredura saía de `Math.max(JANELA_PADRAO_DIAS, corte)`, o que punha o
piso da **leitura** no mesmo dia que o corte da **seleção** — a varredura pede `due_date_gt` no começo
da janela, a seleção quer vencimento **antes** do limite, e de `corte: 30` para cima as duas condições
viravam mutuamente exclusivas: **zero candidatas, qualquer que fosse o acervo**. Nenhum teste via isso
porque o cliente falso da suíte **ignora os filtros de servidor** de propósito (é o pior caso da
4d.0), e sob ele a janela deixa de ser variável. Hoje a janela é `corte + 30`, há `janela_dias` para
alargar, janela menor ou igual ao corte é **recusa**, e há um cliente de teste que respeita
`due_date_gt`/`due_date_lt` — sem ele o conserto não seria demonstrável.

Os outros seis, em uma linha cada:

- **A conferência da menção virou best-effort.** O `GET` de conferência rodava **fora** do `try` do
  `POST`: um 5xx ali jogava exceção para fora do `postarComentario`, o `registrarCobranca` não rodava,
  e o comentário ficava **publicado sem linha em `cobrancas`** — tarefa que volta para a fila e é
  cobrada outra vez, que é o dano que o teto existe para impedir. Falha agora vira "não conferido".
- **`conferir_no_clickup` parou de prometer o que não faz na prévia.** Ele confere a menção *depois* de
  comentar; nunca procurou cobrança feita fora deste repo. E a ressalva do registro **local** estava
  gateada em `!mencao_conferida`, então a única chamada que se anunciava olhando fora do registro era
  justamente a que parava de avisar que não olhou.
- **Pessoa sem `username` não é mencionada**, e a tarefa sem ninguém mencionável é **pulada** com o
  motivo (a decisão nova na tabela acima).
- **A recusa do teto de páginas conta o recorte de verdade** — `1 lista(s)`, em vez de "0 space(s)"
  nos recortes por pasta e lista — e manda estreitar a **janela**, não o `corte`, que a alarga.
- **O `http` de `cobrancas` é o status observado**: `postComStatus` no cliente, porque um `201`
  gravado como `200` numa coluna append-only é incorrigível depois.
- **A fixture da suíte ficou realista**: a tarefa padrão vencia há 45 dias e só voltava porque o
  cliente falso ignora filtro — da API real, com a janela padrão, ela não viria.

**O que continua faltando é a publicação.** Uma rodada com `cobrar`, `max_cobrancas: 2`, conferindo no
ClickUp: que os comentários aparecem com a menção **viva**, que a pessoa mencionada **recebeu** a
notificação (é o ponto aberto da medição de 29/10 e o que decide o `assignee`), que rodar de novo
cobra **zero**, e que `cobrancas` tem as linhas com `comment_id`. **O que ela medir volta para cá.**

---

## P9. Caminho crítico

```
B1 ✔ (repo privado, repo único, master sem trava de push — 23/10)

B2 (token)    ──┬──> F1 (selo) ──> F2 (plano+paridade) ──> F3a (ler+custo) ──> F3b (aplicar)
F0 (fundação) ──┘   0.1 ✔                                                           │
   └── 0.7 goldens (fazer já)                                                       │
   └── 0.8/B3 teste de 10 min ✔ (27/10) ───────────────────> F4 (apps) <────────────┘
                                                                  │
                                                            4.1 ✔ (andaime) → 4.2 ✔ (dash do plano)
                                                                  │          4.3 · 4.4 · 4.5 · 4.6
                                                                  ├──> F4b ✔ (status, ▲14 — 28/10)
                                                                  │       └──> F4d ✔ (cobrança, ▲18 — 30/10)
                                                                  └──> F4c ✔ (avulso, ▲17 — 29/10)
```

A **F4b** pendia só da **4.1** — o andaime de arquivo único, fechado em 27/10/2026 — e **fechou em
28/10/2026**, com as cinco tarefas. A **F4c** (§P8e) não pendia de nada da fase 4: ela é servidor e
núcleo, sem view nenhuma, e **fechou em 29/10/2026** com as oito tarefas. A **F4d** (§P8f) é a única
que **pende de outra fase**: ela escreve com base na varredura da 4b, e sem `varrerTarefas` não havia
de onde tirar as vencidas — **fechou em 30/10/2026**, com as oito tarefas e sem o ensaio real, que é
humano (§P8f.3). O que resta da fase 4 são as views **4.3, 4.4 e 4.5** e o teste
de §3.4 da **4.6**: três frentes independentes entre si, e independentes do que já está de pé. Se
houver duas pessoas, é o segundo ponto do projeto em que a segunda rende (o primeiro foi 3a.1/3a.2).

Dá para paralelizar pouco, e vale dizer onde: **0.7 e 0.8 são independentes de todo o resto** e
podem sair hoje; **1.5 (a resolução dos nomes do CSV)** é trabalho humano que roda em paralelo com
1.1–1.3; e **3a.1/3a.2 (cliente e balde)** não dependem da fase 2 — se houver duas frentes, é aí que
a segunda rende.

Sequência recomendada para a próxima sessão, já com a 0.1 feita: **0.7 → 0.8 → 0.2 → 0.9**. As duas
primeiras entregam a especificação executável e a resposta que destrava a fase 4, antes de haver
qualquer código para manter.

---

## P10. Riscos, e o que se faz com cada um

| Risco | Probabilidade | Plano B |
|---|---|---|
| Paridade falhando por data/fuso | **alta** se `TZ` não for pinado | ▲2. Um teste que falharia em UTC é a guarda |
| ~~Nomes do CSV sem resolução limpa (fase 1.5)~~ | **eliminado em 23/10/2026** | Medido contra os 73 membros reais: **20 de 20 resolvem sozinhos**, zero ambíguos. O `rotulo` (▲1) continua necessário por outro motivo — `Emily` e `Emily Lima` são dois rótulos da mesma pessoa |
| ~~App não renderiza (issue #165)~~ | **eliminado em 27/10/2026** | Medido no Desktop 3.6556.2: renderizou e é interativo. O plano B (fase 4 espera, **sem** HTTP+SPA) fica escrito porque continua sendo a resposta certa se um host futuro falhar |
| **A dash de status pedir mais do que a emenda do ▲14 autoriza** — fechadas, acervo histórico, outro space | **média**, e é pedido de produto, não bug | O limite está escrito no ▲14 e tem guarda na 4b.5. Quando pedirem acervo histórico, a resposta é **uma fase nova aqui, com medição na frente** — o cache do Python saiu de cena (**▲16**), e nem por isso a saída é varrer mais páginas |
| **Contagem por pessoa que "não fecha"** com o total | **alta** — 151 das 571 tarefas não têm responsável | §8b.1: o número de órfãs vai na tela. É mitigação de interface, não de cálculo |
| Par de versões `ext-apps` × `server`/`core` incompatível no `pnpm install` | média | Cair para `ext-apps@1.7.5` + `@modelcontextprotocol/sdk ^1.24.0` (§9.2 já prevê). Decidir no install, não antes |
| Fase 3b maior que o previsto | média | ▲4 já a cortou pela metade. Dentro dela, a ordem é 3b.1→3b.5 (retomada) **antes** de 3b.6–3b.8 |
| `resource templates` (`clickup-mcp://templates/{slug}`) não suportado na versão instalada | média | §10.2 já marca como a conferir. Toda leitura tem ferramenta equivalente, então o custo é zero |
| **Cadastro de equipe num repo pessoal** (B1a): quem não for convidado como colaborador não tem grade nenhuma, e o convite é um a um | **alta** — é certeza, não risco: acontece no dia em que a segunda pessoa usar o produto | Convidar as quatro pessoas com escrita antes da fase 1 terminar. Se virar atrito, transferir o repo para a `LOGOS-Editora` — é uma operação do GitHub e **não** muda nada do código |
| **Binário pré-compilado que não roda nesta máquina** (NixOS sem `nix-ld`) | **confirmada** no `biome`, na fase 0 | Preferir ferramenta estática ou pura-JS. Já resolvido com `oxfmt`; o próximo candidato a morder é algum binário de build da fase 4 — o `vite` é puro JS, então o risco é baixo |
| ~~Teto de 100 req/min diferente do suposto (§14, questão 2)~~ | **confirmado em 23/10/2026** | `x-ratelimit-limit: 100` na resposta real. O balde continua lendo o número de uma env e os headers continuam sendo autoridade, mas a estimativa de §8.1 está sobre terreno firme |

---

## P11. O que este plano **não** cobre, de propósito

A fase 5 do §13 inteira (`kind: container`, rotinas, `.mcpb`, chaveiro, `exportar_procedencia`,
proxy stdio↔HTTP, template nativo) — cada item com gatilho próprio, e nenhum presente hoje. E as
questões 6 e 7 do §14 (o dashboard Python ler o arquivo daqui, e o corte da escrita do Python), que
eram trabalho **no outro repo** — e que o **▲16** fechou de outra maneira: com a API Python
aposentada em 28/10/2026, elas não têm mais quem as faça nem para quem. O que sobra delas é a porta
destrancada do §11.2 (`dados.db` em `mode=ro`, snapshot do `manutencao`), que não custa nada e não é
trabalho.
