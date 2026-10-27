# Escopo: `clickup-mcp` — v3 (MCP local)

23/10/2026 · escopo para revisão, nada implementado ainda · **substitui o
[`ESCOPO-V2.md`](ESCOPO-V2.md) do mesmo dia**, que fica como histórico junto com o
[`ESCOPO.md`](ESCOPO.md) de 22/10. O que mudou e por quê está em §0.

**A alteração que gera este documento:** o produto é um **MCP local**. Com isso, autenticação
deixa de ser assunto (a única credencial é o **token do ClickUp da própria pessoa**), o
**dashboard para serviços externos sai de escopo** e vai para outro projeto, e as **"dashes"
dentro do Claude ficam** — porque há suporte oficial para isso, e ele foi **conferido** (§3, com
as fontes e as datas).

**Respondido em 23/10/2026, na primeira revisão deste v3:** o produto é usado no **Claude Code e no
Claude Desktop, além de outras IAs** — o que torna a independência de host uma restrição de primeira
classe, não um bônus (§3.6); e a grade do selo fica em **YAML versionado em git** (D2 confirmado,
§4.1).

MCP local (stdio) para interagir com o ClickUp a partir de **templates YAML versionados** e de um
cadastro de **selo** (a tabela de tarefas × executores), com **o token do ClickUp da pessoa** para
agir, **SQLite local** para cache e registro de execução, **MCP Apps** para a grade do selo e o
acompanhamento da execução, e as convenções do `barca-db` no que ainda se aplica.

---

## 0. O que mudou em relação ao `ESCOPO-V2.md`

O v2 desenhava **um serviço**: SPA + REST + MCP por Streamable HTTP, login (local agora, Google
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
assíncrona e retomada (§8); os guardrails `plan_hash` + `dry_run` + allowlist de destino (§7); a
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
- **`app.connect()` antes de registrar handler**, e altura não-zero: as duas causas mais comuns de
  "a chamada aparece e o app não".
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

As três tabelas de registro são **append-only** por dois gatilhos escritos à mão (`sem_update`,
`sem_delete`; em `chamadas`, só `sem_update`), com a **única** exceção declarada no schema com o
motivo: a retenção de `chamadas` em 90 dias. Isso não é imutabilidade por papel — um `DROP TRIGGER`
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
2. **Allowlist de destino de escrita.** `CLICKUP_WRITE_SCOPE=space:90177957205,folder:…`. Toda
   escrita resolve o destino **até o space** e recusa fora da lista. **Sem a env, o padrão é só o
   space de testes `90177957205`** — produção exige configuração explícita no host.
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
| Destino vindo de `space_padrao` do selo, sem varrer a árvore | a `arvore` é para o humano decidir, não para o plano descobrir |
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
| `aplicar` | (pelo app) | Cria. Exige `plan_hash` e `confirmar: true`. Devolve `execucao_id` na hora (§8.4). |
| `status_execucao` | `execucao` | `47/129 requisições, 2 erros, ~1min restante`, e a posição na fila (§8.6). |
| `retomar_execucao` | — | Continua de onde parou, pulando nó que já tem `clickup_id` (§8.5). Não duplica. |
| `minhas_execucoes` | — | Histórico com status, `plan_hash`, requisições gastas e ids criados. |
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
| **Estado do trabalho** — progresso, atraso, volume por selo | **ClickUp**; o cache é do dashboard Python | **Não aqui**, e agora nem por discussão: §11.1 |

### 11.1 Por que estado do ClickUp continua fora — e ficou ainda mais claro

No v2 havia dois impedimentos: não haveria de quem usar o token numa varredura de fundo, e a
sincronização completa (**165–183 s de requisições contínuas** para 11,4 mil tarefas) deixaria
qualquer `aplicar` sem ficha contra o teto de §8. **Num MCP local entra um terceiro, e ele é
decisivo: não há processo.** O servidor só existe enquanto o host está aberto (§2.4) — um sync
noturno precisaria de um daemon, que é exatamente o que este desenho não tem.

E o argumento final é o mesmo: **já está feito**, em ~1500 linhas de Python com números conferidos
contra o ClickUp real (11,4 mil tarefas, 27 spaces, cache respondendo em 110–130 ms) e um painel em
pé. Reescrever aqui seria trocar código provado por código novo sem ganho.

### 11.2 A ponte, que é um arquivo e não uma API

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
| Guardrails | Escrita fora da allowlist recusada; `aplicar` sem `plan_hash` recusado; `plan_hash` de outro token recusado; sem token, escrita recusa com a frase que diz onde pôr o token. |
| Integração real | **Manual, atrás de flag**, só no space `90177957205`, apagando o que criar. Inclui o contrato dos dois endpoints não documentados (`override_statuses` no `PUT /list/{id}`, `POST /list/{id}/field`), verificados em 19/10/2026. |
| **Teto de resposta** (§3.6) | Toda ferramenta de lista, no pior caso real (5 selos, um mês de execuções, `posts-instagram` inteiro), responde abaixo do orçamento do host mais restrito — o teste mede os caracteres da resposta e falha acima do limite declarado, em vez de confiar no agregado. |
| **Host real** | Manual, com lista no `README`: acoplar no **Claude Code**, no **Claude Desktop** e em **um terceiro host** (Cursor ou VS Code), rodar `meu_acesso` → `planejar` → `aplicar` no space de testes, e conferir que a app renderiza onde há suporte e que o **texto** responde igual onde não há (§3.4, §3.5, §3.6). |

---

## 13. Fases

Cada fase é uma branch com critério de pronto.

| Fase | Entrega | Pronto quando |
|---|---|---|
| **0 — Fundação local** | Repo de um pacote, TS 7, oxlint/biome/vitest, as guardas de §9.3 no CI com branch protection, `CLAUDE.md` e `docs/{copias,dependencias}.md`. Servidor **stdio** com `meu_acesso`, logger em **stderr**, config/token de §2.3, SQLite + `schema.sql` + pragmas, e os trechos de config do §9.4 no `README` (Claude Code, Claude Desktop, Cursor, VS Code). **E o teste de dez minutos de §3.5.** | Acopla no **Claude Code**, no **Claude Desktop** e em **um terceiro host** (Cursor ou VS Code), e `meu_acesso` responde com impressão digital nos três; token em arquivo frouxo é recusado no boot; a guarda de `stdout` reprova um `console.log` plantado; **está escrito no `README` se o app de exemplo renderizou no Desktop, com a versão do app** |
| **1 — Selo** | `selos/selos.yaml` com `zod`; `clickup_members` + `GET /team`; importação do `equipes.csv`; os quatro deltas de §4.4 preservando comentário; `conferir_selos` | A grade dos 5 selos está no YAML com **id e nome**; adicionar/remover tarefa e pessoa funciona e gera **um commit legível**; pessoa fora do workspace aparece em `conferir_selos` |
| **2 — Templates e plano** | Porte de `placeholders`, `assignments`, `buildPlan` (`repeat`, `due_in_months`, `statuses`, `custom_fields`, `checklists`, `subtasks`); `vars` tipadas; precedência de §5.2; `assign_by_selo` e a leitura compatível de `assign_by_team`; `validar_template` no CI | Os 5 templates × 5 selos produzem plano **idêntico** ao `--dry-run` do `cucli` (golden); o plano mostra origem de cada variável e qual linha casou com qual tarefa |
| **3 — Aplicar** | Cliente ClickUp em TS com retry/429/paginação e balde **persistido**; `planejar` com custo e estimativa (§8.2); `aplicar` assíncrono com `execucao_id`, fila, `status_execucao` e `retomar_execucao`; `plan_hash` e allowlist; `execucoes`/`execucao_itens` com `node_id`; `manutencao` | Uma lista real criada no space de testes e apagada; aplicar sem `plan_hash`, fora da allowlist ou sem token é recusado com frase; a execução está no registro com impressão digital, requisições gastas e ids; **matar o processo no meio de um `posts-instagram` e retomar não duplica nenhuma tarefa** |
| **4 — As dashes** | `selo_grade`, `plano`, `execucao` e `conferencia` como MCP Apps: `registerAppTool`/`registerAppResource`, capacidade declarada, bundle de arquivo único, sem `ui.domain`, dado só por `ontoolresult`/`callServerTool` (§3.2) | As quatro renderizam no Claude Desktop e são usáveis; **as mesmas ferramentas respondem completas no Claude Code e no terceiro host**, com os testes de §3.4 e do teto de resposta verdes; nenhum app faz requisição a origem externa |
| **5 — Depois** | §15: `kind: container` (folder/space), rotinas agendadas, `.mcpb` de um clique, chaveiro do sistema, `exportar_procedencia`, proxy/`--http` para host que não fala stdio, importar template nativo | Cada um com gatilho próprio, nenhum presente hoje |

A ordem tem dois propósitos: a **1 antes da 2** porque o template de hoje depende da grade do selo
(`assign_by_team`), e portar o motor de plano sem ter de onde tirar os responsáveis significaria
escrever um stub e depois trocá-lo; e as **apps por último** porque são a parte cuja viabilidade
depende de host de terceiro (§3.5) — e o produto precisa estar inteiro **antes** de depender disso.

---

## 14. Questões em aberto

**Resolvidas em 23/10/2026 por esta revisão:** a forma (MCP local stdio, D1); a credencial (token do
ClickUp em env ou arquivo `600`, sem cofre, D3); o fim da autenticação de pessoa (D9); a saída do
dashboard externo (D10); o suporte a dash no Claude, que foi **conferido** e virou a §3 inteira
(D11) — com a ressalva de §3.5; e, na revisão deste v3: **os hosts** (Claude Code + Claude Desktop +
outras IAs, D13 → §3.6, que é o que torna o contrato de texto e o orçamento de resposta
obrigatórios) e **a grade do selo em YAML+git** (D2 → §4.1, com os deltas commitando e o
`conferir_selos` avisando de arquivo sujo ou atrás do remoto).

1. **Quem clona o repo, e onde ele mora?** É o que sobrou da questão do selo, e é operação, não
   código: com YAML+git, quem não tem o repo não tem cadastro. Decidir o remoto (GitHub do grupo?),
   quem tem escrita, e se o `selos.yaml` e os `templates/` ficam **neste** repo ou num repo de dados
   separado — a segunda opção deixa o código mergeável por PR sem que editar um selo exija isso.
2. **O plano do workspace sobe o teto de 100 req/min?** Vale conferir **antes** de investir em §8.10,
   porque mudaria o orçamento por um fator grande. O desenho não quebra se o teto subir: o balde lê o
   número de uma env e os cabeçalhos corrigem o resto.
3. **Quais spaces entram na allowlist, e quem decide?** O padrão proposto é só o space de testes
   `90177957205`, e a mudança é edição de config do host — o que, num MCP local, significa que **cada
   pessoa pode mudar a sua**. Se isso incomoda, a allowlist precisa sair da env e ir para um arquivo
   em git, como o selo.
4. **Todo mundo tem token com escrita nos spaces dos selos?** Dois casos a decidir: pessoa sem token
   (recusa com frase, é a proposta) e pessoa com token sem permissão no destino (401 do ClickUp, que
   a mensagem precisa traduzir em vez de repassar).
5. **Os selos são os 5 do `equipes.csv` ou os 14 de `core.business_units`?** Mantida a decisão do v1
   (cadastro próprio, divergência aceita e documentada) — e em YAML não há nem como haver FK. As duas
   armadilhas de nome continuam valendo porque quem cadastra é humano lendo nome: "Logos Editora" é
   **entidade fiscal, nunca selo**, e o selo de slug `logoseditora` chama-se **Clube de Filosofia**.
6. **O dashboard Python vai ler o arquivo daqui (§11.2) e quem faz esse trabalho?** É trabalho no
   outro repo, e é de longe o melhor retorno das três formas de exposição — mas não acontece por
   estar escrito aqui.
7. **O corte da escrita do Python continua pendente**, e continua sendo trabalho no outro repo.
   Enquanto `/v1/templates|equipes|regras` aceitarem `POST`/`PUT`/`PATCH`/`DELETE`, template editado
   lá não aparece aqui — e o modo de falha é o pior: silencioso, descoberto quando uma lista nasce
   com a receita velha.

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
- **Dashboard, sincronização, cache e snapshots do estado do ClickUp** — ficam no Python (~1500
  linhas com números conferidos contra o ClickUp real). Aqui não há processo que viva sem ninguém
  conectado (§11.1).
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
- **Apagar lista, folder, space ou tarefa no ClickUp** — não é ferramenta em nenhuma versão.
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
