# Escopo: `clickup-mcp` — v2

> **Histórico — substituído pelo [`ESCOPO-V3.md`](ESCOPO-V3.md) de 23/10/2026**, que troca a
> premissa: o produto é um **MCP local** (stdio), sem servidor HTTP, sem SPA e sem autenticação
> de pessoa; o dashboard para serviço externo sai de escopo; e as views dentro do Claude passam a
> ser **MCP Apps**. O que este documento desenha sobre selo, templates, plano, orçamento de
> requisições e guardrails continua valendo e foi carregado para o v3.

23/10/2026 · escopo para revisão, nada implementado ainda · **substitui o [`ESCOPO.md`](ESCOPO.md) de
22/10/2026**, que fica como histórico (o que mudou e por quê está em §0).

**Decidido em 23/10/2026, depois da primeira revisão:** repo próprio (D7), TypeScript, e as
convenções **e restrições** do `barca-db` copiadas com guarda própria para cada uma (§9.3); a
autenticação é **abstraída atrás de um provider**, com **autenticação local na primeira
implementação** e o Google como a segunda (D9, §2.4); e o teto de **100 req/min por token** do
ClickUp entra como restrição de primeira classe, porque é ele que dita a experiência da execução
(§9 novo).

MCP para interagir com o ClickUp a partir de **templates YAML versionados** e de um cadastro de
**selo** (a tabela de tarefas × executores), com **autenticação trocável** (local agora, Google
depois), **token do ClickUp de cada pessoa** para agir, banco **SQLite** com auditoria de quem fez o
quê e quando, e as convenções do `barca-db`.

Fontes lidas para este documento, não de memória: `novo_escopo.md`;
`/home/lucas/clickup-cli` (os 5 templates reais, `equipes.csv`, `core/assignments.py`, a tabela de
endpoints do `CLAUDE.md`); `/home/lucas/barca-db/apps/parking` (`api/schema/schema.sql`,
`api/src/db.ts`, `lib/trilha.ts`, `lib/googleSso.ts`, `lib/jwt.ts`, `lib/cookies.ts`,
`middleware/auth.ts`, `CLAUDE.md`); e o `CLAUDE.md` da raiz do `barca-db` (idioma, fronteiras de
import, regra de autoria, versões).

---

## 0. O que mudou em relação ao `ESCOPO.md` de 22/10

O escopo anterior desenhava um MCP **stdio**, sem autenticação de pessoa, com um único token `pk_`
de serviço, e com duas entregas grandes além do núcleo: templates de `folder`/`space` e
**rotinas agendadas**. O
`novo_escopo.md` muda a premissa em quatro pontos, e cada um tem consequência:

| Requisito novo | Consequência |
|---|---|
| **Autenticação de pessoa** nos padrões do `parking` | Login é coisa de **navegador** — e, se o provider for de redirect, só existe lá. Um MCP stdio não tem navegador, então o produto deixa de ser um binário acoplado ao cliente: passa a ser **um serviço** com uma tela e com o MCP por HTTP. §2 |
| **Cada pessoa informa o próprio token do ClickUp** | O token deixa de ser configuração do servidor e passa a ser **credencial por pessoa**, guardada, cifrada e auditada. E muda quem aparece como autor da tarefa dentro do ClickUp: a pessoa, não um robô. §5.3, §7 |
| **Auditoria mais completa**: quem agiu, quando | A trilha de linha do `parking` **não** cobre o que importa aqui: criar lista no ClickUp não muda linha nenhuma no SQLite. Entra uma segunda camada de auditoria, de efeito externo. §5.2 |
| **100 req/min por token** (restrição da API, informada em 23/10/2026) | É o recurso mais escasso do produto: um mês dos 5 selos são ~850 requisições, ~10 min com um token só. Entra como seção própria, porque dita o custo impresso no plano, a execução **assíncrona**, a retomada, a fila por token e o teto útil de concorrência. §8 |
| O pedido fala de **templates** e **selo**; não fala de folder, space nem rotina | `kind: container` e rotinas agendadas **saem da v1** e vão para §15 com o desenho preservado (o do escopo v1 continua válido; nada foi descartado por erro). Isso encurta o caminho até o produto funcionando. |

O que **continua valendo** do v1, sem mudança: o porte 1:1 da lógica pura do `cucli`
(`placeholders`, `assignments`, `build_plan`) e o teste de paridade por golden file (§12); o
comportamento do cliente HTTP (retry, 429 até o `X-RateLimit-Reset`, paginação, `Authorization`
**sem** `Bearer`); aposentar a escrita do Python para não ter duas fontes da verdade (D1 do v1,
reafirmado em §15); e os guardrails `plan_hash` + `dry_run` + allowlist de destino (§7).

---

## 1. Decisões

| # | Pergunta | Decisão |
|---|---|---|
| **D1** | Como um login de navegador conversa com um MCP? | **Um serviço, duas portas, uma origem.** SPA + REST com sessão em cookie `httpOnly` (molde do `parking`) e o MCP em **Streamable HTTP** no mesmo Express, mesmo banco, mesmo deploy. §2.1 |
| **D2** | Onde a pessoa informa o token do ClickUp? | **Só na tela, nunca numa ferramenta MCP.** Não existe ferramenta `informar_token`: token digitado numa conversa vira contexto do modelo, log do cliente e histórico. §2.2 |
| **D3** | Como o cliente MCP se autentica como a pessoa? | **Chave pessoal (`cuk_`) emitida na tela, depois do login**, enviada como `Authorization: Bearer`. OAuth 2.1 do spec do MCP fica para quando um cliente exigir. §2.3 |
| **D4** | No selo, guardar o **id** do ClickUp ou o **nome**? | **Os dois, com o id como autoridade e o nome como rótulo** — e a resolução acontece **no cadastro**, nunca na hora de criar a lista. §3.2 |
| **D5** | "Variáveis por selo" vem do selo ou do template? | **Dos dois, com uma cadeia de precedência única**, e o plano **diz de onde cada valor veio**. §4.3 |
| **D6** | Auditoria | **Duas camadas**: a trilha derivada do `parking` para as linhas do banco, e `execucoes`/`execucao_itens` para cada escrita no ClickUp. As duas append-only. §5 |
| **D7** | Onde mora o código? | **Repo próprio em `/home/lucas/clickup_mcp`**, em TypeScript, no formato de **um app** do `barca-db` (`api/` + `frontend/`, como o `apps/parking`) — não no formato do monorepo. As convenções do `barca-db` valem, e **as restrições também** — cada uma com guarda própria, porque os gates do monorepo não alcançam daqui. §9 |
| **D10** | Expor dado para dashboard, IA e serviço externo? | **Procedência sim, estado não.** O que este banco tem (cadastro, o que foi criado, por quem, a que custo) vai para a IA pelo próprio MCP e, quando houver consumidor nomeado, por REST de leitura com chave `cuk_` de escopo `ler`. **Estado do trabalho no ClickUp fica fora** — exigiria token de serviço e orçamento de requisições que o desenho não tem. §11 |
| **D8** | Escopo da v1 | `kind: list` só. Folder, space e rotinas ficam para depois (§15), com o desenho do v1 preservado. |
| **D9** | Como a autenticação é desenhada? | **Abstraída atrás de um `AuthProvider`**: ele só responde *quem é esta pessoa*, e tudo a jusante (sessão, papéis, autoria, cofre de token, chaves) conhece apenas um e-mail. **Primeira implementação: `local`**, sem Google. **Segunda: `google`**, por Authorization Code + OIDC verificado no servidor, com client `Internal`, escopos `openid email profile` e nenhuma credencial do Google guardada. §2.4 |

---

## 2. Forma do produto: um serviço, duas portas

O formato é o de **um app** do `barca-db` — `api/` + `frontend/`, dois `package.json`, um lockfile,
como o `apps/parking` — e **não** o do monorepo (sem `packages/*`, sem Nx, sem changesets):

```
clickup_mcp/
  api/
    schema/        schema.sql + alteracoes/AAAA-MM-DD-*.sql + carga-inicial.sql
    src/
      core/        o núcleo: plano, selos, templates, cliente ClickUp, validação.
                   Sem Express, sem console.log, sem process.exit — e há teste que falha se entrar.
      auth/        o AuthProvider e as implementações (local agora, google depois) — §2.4
      lib/         db.ts, trilha.ts, autoria.ts, jwt.ts, cookies.ts, viewer.ts, logger.ts,
                   loadEnv.ts — é onde moram as cópias do parking e do backend-shared
      routes/      /api/auth/*  provider de autenticação + sessão em cookie httpOnly
                   /api/*       REST do cadastro e do planejar/aplicar  (o que a SPA consome)
      mcp/         /mcp         Streamable HTTP, com chave pessoal      (o que o agente consome)
      middleware/  requireAuth, requirePermission, autoria
  frontend/
    src/           SPA React: login, cofre do token, grade do selo, templates, histórico
  scripts/         as guardas de §9.3 (o que o fast-gates fazia lá)
  docs/            estes dois escopos, o CLAUDE.md do repo e docs/copias.md
```

Um processo, um arquivo SQLite, três superfícies — e o `core/` é a fronteira que importa: **a rota
REST e a ferramenta MCP chamam a mesma `applyTemplate()`**, então trocar a porta não toca o núcleo.
Com o núcleo dentro do `api/`, essa fronteira não é topologia de pacote: é **teste**, exatamente
como no `cucli` (cuja suíte falha se `cucli/core` usar `print`, `argparse` ou `sys.exit`). O
`core/` não importa `express`, não escreve em `stdout` e não conhece `routes/` nem `mcp/` — §9.3.

### 2.1 Por que a autenticação arrasta uma tela (e por que isso é bom aqui)

A tela existe por três razões que **não dependem do provider**: é onde o token do ClickUp é colado
sem passar pelo modelo (§2.2); é onde a grade do selo é editada (tarefas × pessoas é trabalho de
tela, não de conversa); e é onde o histórico de execuções é lido por quem não está num cliente MCP.
E uma quarta que depende: se o provider for de redirect (o Google), o navegador é o **único** lugar
onde o fluxo pode acontecer — um MCP stdio não tem onde abri-lo.

**A metade que não muda quando o provider trocar** é justamente a que importa para a segurança da
sessão, e ela é copiada do `parking`: o JWT da sessão **só** em cookie `httpOnly` + `SameSite=Lax`
(+ `Secure` em produção), nunca em `localStorage` — o token é assinado, então adulterá-lo não compra
nada; o que `localStorage` custa é **exfiltração**, porque qualquer script na página lê a sessão e a
leva para fora, onde vale 12 h. `Authorization: Bearer` segue aceito e com prioridade, que é o
caminho do teste de rota e do cliente não-browser. `SameSite=Lax` é o que fecha o CSRF que o cookie
reabre, e dá para usar sem `Domain` porque a SPA e a API são a **mesma origem**. O poder
(`admin`/`super`) não viaja no token: é relido do banco a cada requisição.

Que essa metade seja provider-independente é o que torna a troca de §2.4 barata — nenhuma linha de
sessão, autorização, autoria ou cofre muda quando o Google entrar.

> **O arquivo é cópia, não import — e isso já era verdade dentro do monorepo.** O `googleSso.ts`
> do `parking` é cópia do `people` por decisão explícita (`apps/*` não importa de `apps/*`), com o
> motivo escrito no cabeçalho: "copiar o arquivo, não reescrever — o que torna isto seguro são
> detalhes que uma reescrita perde em silêncio". Em repo próprio o gesto é o mesmo, só atravessa
> uma fronteira a mais: copiar `googleSso.ts`, `ssoLocal.ts`, `jwt.ts`, `cookies.ts` e `viewer.ts`,
> trocar o prefixo das envs (`CLICKUP_*`) e o retorno cadastrado no client. **Cada arquivo copiado
> leva no cabeçalho de onde veio, com data** — é o que permite reconferir quando o original mudar,
> já que não há mais lockstep de monorepo.

### 2.2 O token do ClickUp não passa pelo contexto do modelo

O requisito diz "para fazer ações, o usuário deve informar seu token do ClickUp". A leitura literal
— uma ferramenta MCP `informar_token(token)` — é a forma **errada** de atender, e vale escrever por
quê, porque é tentador:

um `pk_` digitado numa conversa entra no contexto do modelo, no transcript do cliente, no log de
quem hospeda o modelo e no histórico de quem copiou e colou. Ele vale para **todo** o workspace, não
expira, e não há como saber depois por onde passou. Nenhum guardrail do servidor alcança isso: o
estrago acontece antes do primeiro byte chegar aqui.

Então: **o token é submetido só por `POST /api/clickup-token`, da tela, sobre a sessão autenticada.** O
MCP tem uma ferramenta `meu_acesso`, que responde se existe token e mostra a **impressão digital**
(`pk_…` + 12 hex de `sha256`), nunca o valor. Sem token, as ferramentas de escrita recusam com a
frase que manda para a tela — e **nunca** caem num token de serviço, porque aí a auditoria passaria
a apontar para o robô em vez da pessoa.

Guardado cifrado (AES-256-GCM, chave em env, `key_version` para rotação), nunca devolvido por rota
nem por ferramenta, nunca logado, e com a armadilha de trilha de §5.3 resolvida.

### 2.3 Como o cliente MCP se autentica

A porta `/mcp` precisa saber **qual pessoa** está do outro lado, para escolher o token e carimbar a
auditoria. Três caminhos, e a escolha é a do meio:

| Caminho | Por que não / por que sim |
|---|---|
| OAuth 2.1 do spec do MCP (metadata + DCR, delegando o login ao Google) | É o destino certo e o SDK 1.29 traz o router (`mcpAuthRouter`, `requireBearerAuth` — **confira os nomes na versão que o pnpm instalar**, não neste parágrafo). Mas é a parte mais caiada do spec, e nenhum cliente nosso exige hoje. **Fase posterior.** |
| **Chave pessoal `cuk_`, emitida na tela depois do login** | **Escolhido.** O login continua sendo a única forma de *obter* acesso; a chave é só o portador dele. Guardada como `sha256`, com prefixo visível, escopo (`ler` < `aplicar` < `admin`), validade e revogação — é o desenho do `api/auth.py` do `cucli`, que já existe e já foi pressionado. Todo cliente MCP sabe mandar um header fixo. |
| Token do ClickUp direto como credencial do MCP | Não: confunde identidade com permissão externa, e devolve o token para o contexto do cliente, que é exatamente o que §2.2 evita. |

Transporte **stateless** (`sessionIdGenerator: undefined`): o estado deste produto está no SQLite,
não na conexão, e stateless é o que sobrevive a reinício de container e a um `curl` de teste.

### 2.4 D9: a autenticação é abstraída — `local` primeiro, Google depois

**A linha é desenhada num lugar só: o provider responde *quem é esta pessoa*, e nada a jusante sabe
como ele descobriu.**

```ts
// api/src/auth/provider.ts — não conhece Express, cookie, banco nem ClickUp
export type ProviderId = 'local' | 'google';

export interface Identity {
  email: string;        // minúsculo, @barca.cc — é a chave de TUDO a jusante
  name: string | null;
  provider: ProviderId; // COMO a identidade foi estabelecida; vai para a trilha
}

export interface AuthProvider {
  readonly id: ProviderId;
  /** 'senha' (formulário) ou 'redirect' (ida ao IdP) — é o que a tela de login desenha. */
  readonly forma: 'senha' | 'redirect';
  /** Monta as rotas próprias sob /api/auth/. Termina chamando `conclui(identity)`. */
  monta(router: Router, conclui: (id: Identity) => Promise<void>): void;
}
```

| Do provider | Compartilhado, e **não muda** na troca |
|---|---|
| As rotas próprias (`/password` ou `/google/start`+`/callback`) | `estabeleceSessao()`: assina o JWT e grava o cookie `httpOnly` |
| Provar a identidade (senha conferida, ou `id_token` verificado) | A regra de domínio: e-mail fora de `@barca.cc` é recusado **em qualquer provider** |
| O texto dos erros do próprio fluxo | `requireAuth`, `loadViewer`, papéis relidos do banco, `requirePermission` |
| — | Autoria (`comAutor` com o e-mail), cofre de token (§5.3), chaves `cuk_`, `execucoes` |

Duas consequências de desenho que valem ser explícitas:

- **A tela não hardcoda provider.** `GET /api/auth/config` devolve `{provider, forma}`, e a SPA
  desenha formulário de senha ou botão de redirect a partir disso. Trocar o provider não é deploy de
  frontend novo.
- **A trilha grava *qual* provider estabeleceu a identidade**, em `sessoes`/`execucoes` e nas
  chamadas. Isto não é enfeite: identidade local é **auto-afirmada** (quem cria a conta digita o
  e-mail), e identidade do Google é **verificada por terceiro**. Sem a coluna, depois da troca a
  auditoria antiga passaria a parecer tão forte quanto a nova. Com ela, "quem agiu" responde também
  "com que força isso foi provado".

Troca por env: `CLICKUP_AUTH_PROVIDER=local|google`, **um por vez**. Sem fallback — se o Google
cair, o conserto é o Google. Um caminho de senha mantido "só para emergência" é como o caminho de
senha nunca morre, e ele é a parte mais fraca do conjunto.

#### Provider `local` — a primeira implementação

Senha, sem IdP, sem dependência nova: **`scrypt` do `node:crypto`**, salt de 16 bytes por pessoa,
parâmetros de custo **guardados na linha** (para poder subir o custo depois e reescrever o hash no
próximo login bem-sucedido), comparação com `timingSafeEqual`.

- **Não há auto-cadastro.** Conta é criada por `admin` — a equipe é pequena e conhecida, e
  auto-cadastro num app que guarda token de escrita do workspace não tem leitura boa.
- **Senha provisória com troca obrigatória** (`must_change`): o `admin` cria a conta, recebe a
  provisória **uma vez na tela** (nunca em log, nunca por e-mail nosso — não há serviço de e-mail
  aqui) e a entrega pelo canal que já usa; a pessoa troca no primeiro login e só depois a sessão
  vira completa.
- **Trava por conta e por IP**: 5 tentativas erradas → `locked_until` de 15 min, mais
  `express-rate-limit` no IP. Erro de senha e e-mail inexistente respondem **igual**, para não virar
  enumeração de conta.
- **Política mínima**: 12 caracteres, diferente do e-mail. Sem regra de "um número e um símbolo",
  que empurra para senha pior e anotada.
- O primeiro `super` nasce na `carga-inicial.sql` com `must_change = 1` e a provisória vinda de
  `CLICKUP_BOOTSTRAP_PASSWORD`, **lida só no primeiro boot** (depois a env pode sair).

> **O risco, escrito porque é real:** senha sem MFA guardando um cofre de tokens que escrevem no
> workspace inteiro. O que reduz: HTTPS, trava por conta, ausência de auto-cadastro, o cofre sendo
> por pessoa (um vazamento alcança um token, não todos), a allowlist de destino (§7.2) e o teto de
> escrita do próprio token no ClickUp. O que **não** reduz: a falta de segundo fator. Por isso o
> provider `google` não é melhoria opcional — é o passo que tira de nós a custódia de credencial e a
> entrega ao Workspace, que tem MFA. Está na fase 3b (§13), não em "algum dia".

#### Provider `google` — a segunda implementação

**OAuth 2.0 Authorization Code + OpenID Connect, com client próprio e a verificação do `id_token`
feita no nosso servidor.** É o único caminho em que ficamos com a prova da identidade (um `id_token`
assinado pelo Google, conferido contra a JWKS dele) **sem guardar credencial nenhuma do Google**. Os
cinco arquivos do `parking` entram por **cópia**, não reescrita (§2.1).

| Candidato descartado | Por que |
|---|---|
| **Google Identity Services** (botão/One Tap) | O `id_token` chega no **JavaScript** da página antes de chegar ao servidor — e manter material de autenticação fora do alcance de script é exatamente o que a decisão 12 do `parking` existe para garantir. Ganha dispensar o `state` em memória; não compensa, porque o servidor faria a mesma verificação de qualquer jeito. |
| **`google-auth-library`** | Dependência nova no caminho da credencial para substituir ~60 linhas que já tratam rotação de `kid` e já têm teste. Pela regra de dependência do `barca-db` (§9.3, incidente de supply-chain de 20/08/2026), o ônus é de quem acrescenta. |
| **IAP / `oauth2-proxy`** (Caddy `forward_auth`) | Autentica o **navegador**, e `/mcp` não é navegador — continuaria sem identidade. E o app precisa do e-mail *dentro* do processo, porque ele é o autor da trilha e a chave do cofre. Acrescenta um serviço para operar e não remove nada. |
| **Firebase Auth / Auth0 / Clerk** | Um terceiro no caminho da credencial de uma equipe que já tem Workspace, com custo recorrente — e a trava de domínio migraria de código com teste para configuração de painel. |
| ~~Service account + domain-wide delegation~~ | Não é login: é o app podendo **agir como qualquer pessoa** do domínio. |

**O que faz o acoplamento ser apertado — cinco coisas, quatro delas configuração:**

1. **Client "Web application" num projeto DENTRO da organização, `User Type: Internal`.** Só conta
   da org consegue consentir: o Google recusa quem está fora *antes* da nossa conferência, e o app
   dispensa verificação de app público. A trava de domínio passa a valer nos dois lados.
2. **Escopos `openid email profile`, e nada mais.** Nenhuma API do Workspace, nenhuma tela de
   revisão. O app não lê agenda, Drive nem diretório.
3. **`access_type=online`, nenhum refresh token.** É o que mais reduz superfície: o Google é usado
   **uma vez**, para dizer quem é a pessoa; depois a sessão é nossa. Não há token do Google para
   vazar, revogar ou rotacionar — o único segredo persistente é o client secret, no `.env` da VPS.
4. **`hd=barca.cc` no pedido é só dica de tela.** A recusa de verdade é no `id_token`: o claim `hd`
   **e** o domínio do e-mail, mais `email_verified` — fecha a conta de fora que responde por um
   alias do Workspace.
5. **O redirect URI cadastrado é exato**, sem barra no fim, e em dev aponta para a porta do **Vite**
   (é de lá que a SPA é servida), não para a da API. `redirect_uri_mismatch` é o primeiro erro que
   aparece e é sempre deste lado; o `parking` registra até o `curl` que mostra o URI que o app está
   mandando, em vez de supor.

**A cadeia que uma reescrita perde em silêncio:** trava de algoritmo em **RS256 antes** da escolha
da chave (fecha `alg: none` e HS256 assinado com a chave pública); `aud` = nosso client id; `iss`
nos dois valores que o Google usa; `nonce` conferido contra o emitido; `state` assinado, com TTL de
10 min e **de uso único**; JWKS em cache com rebusca quando o `kid` é desconhecido (o Google
rotaciona e já assina com a nova); `email_verified`; e o JWT da sessão entregue por **código opaco
de 60 s trocado por POST**, para não passar na URL e ficar no histórico do navegador.

**Em desenvolvimento**, a flag `CLICKUP_LOCAL_SSO=1` do `ssoLocal.ts` troca o retorno pelo loopback
do Vite, tira o `hd` do pedido e dispensa a conferência de domínio, para dar para entrar com um
client **pessoal** — o client do app, sendo `Internal` e com só o retorno de produção cadastrado,
não fecha na máquina de ninguém. Tudo o mais continua valendo, e **em produção a flag aborta o
boot** em vez de ser ignorada em silêncio.

> **A fraqueza conhecida da cópia:** o `state`/`nonce` pendente fica num `Map` em memória, então
> reiniciar o container no meio de um login derruba **aquele** login (a pessoa clica de novo e
> entra). Aceitável pelo mesmo motivo que no `parking`: **uma réplica, sempre** — dois containers no
> mesmo arquivo SQLite é corrupção, não lentidão. Se um dia houver duas, o conserto é o `nonce` num
> cookie `httpOnly` de 10 min em vez do `Map`.

#### A troca, quando acontecer

Não é migração de dado: a chave a jusante sempre foi o e-mail. `admins`, cofre de token, chaves
`cuk_`, selos e histórico continuam apontando para a mesma pessoa. O que acontece no corte:
`CLICKUP_AUTH_PROVIDER=google`; as credenciais locais ficam **desativadas, não apagadas**
(`disabled_at`, e o histórico de quem as criou segue na trilha); `GET /api/auth/config` passa a
dizer `redirect` e a tela troca sozinha; e a partir dali `Identity.provider = 'google'` nas linhas
novas, o que torna o corte legível na auditoria em vez de invisível.

---

## 3. Selo

> "Uma tabela com tarefas e executores em cada selo. Deve ser possível adicionar/remover tarefas a
> pessoas atribuídas a esses selos."

Hoje isso é o `equipes.csv`: 7 linhas de **tarefa** (`Copy`, `Web`, `Design`, `Edicao`, `Postagem`,
`Roteiro`) × 5 colunas de **selo**, cada célula com zero ou mais pessoas por nome. O mecanismo é o
do `assignments.py`: a tarefa cujo nome **contém** o nome da linha recebe as pessoas da célula.

### 3.1 A tabela, promovida a registro

```sql
CREATE TABLE selos (
  slug             TEXT PRIMARY KEY CHECK (slug GLOB '[a-z][a-z0-9-]*'),
  name             TEXT NOT NULL UNIQUE,      -- 'Logos' — é o que aparece em {{selo}}
  default_space_id TEXT,                      -- onde a estrutura deste selo nasce
  default_folder_id TEXT,
  vars             TEXT NOT NULL DEFAULT '{}',-- json: variáveis por selo (§4.3)
  is_active        INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  ...created_at / updated_at / updated_by
) STRICT;

-- A linha da tabela: o texto que, aparecendo no nome da tarefa, atribui as pessoas abaixo.
CREATE TABLE selo_roles (
  id         INTEGER PRIMARY KEY,
  selo_slug  TEXT NOT NULL REFERENCES selos(slug),
  role       TEXT NOT NULL CHECK (length(trim(role)) >= 3),
  role_norm  TEXT NOT NULL,   -- NFKD sem combinantes, minúsculo: é o que faz 'Edicao' casar 'Edição'
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (selo_slug, role_norm)
) STRICT;

-- A célula: zero ou mais pessoas. id do ClickUp E nome (D4).
CREATE TABLE selo_assignees (
  id              INTEGER PRIMARY KEY,
  role_id         INTEGER NOT NULL REFERENCES selo_roles(id),
  clickup_user_id INTEGER NOT NULL,
  display_name    TEXT NOT NULL,
  resolved_at     TEXT NOT NULL,
  resolved_from   TEXT NOT NULL CHECK (resolved_from IN ('escolha','nome','csv')),
  sort_order      INTEGER NOT NULL DEFAULT 0,
  removed_at      TEXT, removed_by TEXT       -- sair da célula é data, nunca DELETE
) STRICT;
CREATE UNIQUE INDEX selo_assignees_unica ON selo_assignees (role_id, clickup_user_id)
  WHERE removed_at IS NULL;
```

Três regras herdadas da fase 2 do pivô do `cucli`, que continuam valendo: **linha sem ninguém fica
com célula vazia, não desaparece** (senão "sem responsável" acontece por acidente, e ninguém nota);
selo é achado **sem diferenciar acento e maiúscula**, então `Logos` e `logos` não coexistem; e
`role` com menos de 3 caracteres é **recusado** — o casamento é por "contém", e uma linha chamada
`A` atribuiria aquelas pessoas a todas as tarefas do template.

> **O casamento por "contém" é uma armadilha que o plano precisa mostrar.** `Copy` casa com `Copy`,
> `Copywriting` e `Copy Combo`; `Design` casa com `Design` e `Redesign`. Isso é o comportamento de
> hoje e não vai mudar (os 5 templates dependem dele). O que entra é visibilidade: o plano lista,
> por tarefa, **qual linha casou e quais pessoas entraram**, antes de qualquer escrita. Casamento
> indesejado passa a ser visível na revisão em vez de aparecer na notificação de alguém.

### 3.2 A avaliação pedida: id, nome, ou os dois

**Os dois, com o id como autoridade — e, o que importa mais, com a resolução acontecendo no
cadastro, não na criação da lista.** O eixo que decide não é "id ou nome": é **quando** se busca.

Hoje o `resolve_users` roda no caminho de criação: lê `GET /team`, compara nomes (igualdade exata
sem acento tem prioridade; senão, palavras em ordem no `username`/`email`) e falha com a lista
completa de problemas antes de escrever. É um bom algoritmo em lugar errado. Três custos concretos
de buscar por nome na hora de aplicar:

1. **A falha chega no pior momento.** "`'Ana': ambíguo (Ana Paula, Ana Clara)" é um problema de
   *cadastro*, e ele aparece depois de alguém pedir a criação da estrutura do mês — quando o
   conserto exige editar uma planilha e tentar de novo.
2. **Quebra a garantia do `plan_hash`.** O plano é revisado e depois aplicado. Se os responsáveis
   são resolvidos por nome nas duas vezes, uma pessoa que entrou no workspace entre uma e outra
   muda o resultado: o que foi aplicado não é o que foi revisado, sem erro em lugar nenhum.
3. **É rede no caminho de escrita**, disputando o balde de 80 req/min com a criação das tarefas.

E o custo de guardar **só o id**: a tabela fica ilegível (`123456` não diz a ninguém quem é), a
auditoria perde o nome **no instante da ação** (a pessoa pode ser renomeada ou sair depois), e a
mensagem de erro passa a ser "usuário 123456 não existe", que não ajuda ninguém.

Daí o desenho:

- **No cadastro**, a tela mostra um **seletor** de membros do workspace (cache de `GET /team`). A
  pessoa *escolhe*, e `resolved_from = 'escolha'` — ambiguidade de nome simplesmente não existe
  nesse caminho, que é o caminho normal.
- O algoritmo de nome do `assignments.py` é portado 1:1 e **continua existindo** para dois usos:
  importar o `equipes.csv` (`resolved_from = 'csv'`) e a ferramenta MCP que atribui alguém por nome
  (`'nome'`) — ali a ambiguidade falha na hora, que é o lugar certo para falhar.
- **No aplicar**, não há busca: o plano usa os `clickup_user_id` guardados. Determinístico, sem
  rede, e o `plan_hash` volta a significar o que promete.
- O `display_name` é **cópia do instante da resolução**, como o `created_by_name` do `parking`: é o
  que a auditoria precisa, e não há de onde relê-lo se a pessoa sair.

### 3.3 A deriva, que é o preço de guardar id

Guardar id move a falha para outro lugar: a pessoa sai do workspace, ou é desativada, e a célula
aponta para um id que não existe mais. Sem tratamento, isso vira erro na hora de criar a tarefa — ou
pior, atribuição silenciosamente ignorada pela API.

Duas coisas, e as duas no plano, antes de escrever:

- **`conferir_selos`** (rota e ferramenta) reconfere todo `clickup_user_id` guardado contra os
  membros de hoje e devolve três listas: ids que desapareceram, nomes que mudaram (`display_name`
  diferente do `username` atual) e linhas vazias. Roda sob demanda e no primeiro uso do dia.
- **`planejar` recusa** quando alguma pessoa do selo não está mais entre os membros, com a lista
  completa e o nome que ela tinha — na validação inteira, antes da primeira escrita, como hoje.

A tabela `clickup_members` é o cache: `clickup_user_id` (PK), `username`, `email`, `team_id`,
`seen_at`, `missing_since`. Quem sai **não é apagado** — ganha `missing_since`, que é o que permite
dizer "o id 123456 era Kevin, visto por último em 02/10" em vez de "id desconhecido".

### 3.4 Editar: delta, nunca o objeto inteiro

A tela edita a grade do selo inteira, com `version` no corpo e `409` em divergência (é o `ETag`/
`If-Match` do pivô, reduzido ao essencial).

O MCP, **não**: ele edita por **delta**, com ferramentas pequenas —
`adicionar_tarefa_ao_selo`, `remover_tarefa_do_selo`, `atribuir_pessoa`, `desatribuir_pessoa`. O
motivo é concreto: um modelo que recebe "atualizar selo" com o objeto inteiro reenvia o que ele
*acha* que havia, e a linha que ele não conhecia some sem erro nenhum. Delta não tem esse modo de
falha, e cada delta é uma linha de trilha com autor — que é o que o requisito de auditoria pede.

Remover é `removed_at`, nunca `DELETE` (o gatilho gerado recusa `DELETE` em toda tabela), então
"quem tirou o Kevin do Copy do Logos, e quando" é uma consulta, não uma arqueologia.

---

## 4. Templates

### 4.1 Os 5 de hoje continuam valendo sem edição

`sprint`, `box-do-mes`, `conteudo-do-mes`, `posts-instagram`, `videos-youtube`. Arquivo com `list:`
no topo e sem `kind:` **é** `kind: list`. Isso não é cortesia: é o critério de pronto da fase 2
(§13) — os 5 templates × os 5 selos têm de produzir plano **idêntico** ao `--dry-run` do `cucli`.

Guardados como **texto YAML**, não como objeto, com `template_versions` append-only. O motivo é
verificável nos arquivos: `box-do-mes.yaml` e `conteudo-do-mes.yaml` usam âncoras (`&lp`/`*lp`,
`&estatico`/`*estatico`), e todos usam comentário de uso na primeira linha. Reserializar perde os
dois.

### 4.2 `vars` tipadas

Hoje as variáveis são descobertas varrendo `{{...}}` no YAML — funciona, mas não diz tipo nem
default, e o modelo fica adivinhando. Entra um bloco opcional, com a descoberta implícita como
fallback:

```yaml
vars:
  selo:   {type: selo,   required: true}        # a ferramenta oferece a lista de selos válidos
  start:  {type: date,   default: today}
  numero: {type: string, required: true}
  canal:  {type: string, from_selo: true}       # §4.3
selos: [realpolitik, logos, timeless, psicologia, teste]   # ou '*': quem pode aplicar
```

### 4.3 "Variáveis por selo": a cadeia de precedência

O requisito ("os templates devem permitir variáveis por selo") tem duas implementações possíveis, e
as duas resolvem casos diferentes:

- **valor no selo** (`selos.vars`) escala: selo novo não exige editar N templates;
- **valor no template** (`por_selo:`) mantém a receita autocontida e revisável num diff só.

Ficam as duas, com **uma** ordem de precedência, da mais forte para a mais fraca:

```
1. argumento da chamada        planejar(vars: {canal: '@logos'})
2. por_selo do template        por_selo: {logos: {canal: '@logos'}}
3. vars do selo                selos.vars -> {'canal': '@logos'}
4. default do template         vars: {canal: {default: '@barca'}}
5. required: true e nada acima -> ERRO (nunca string vazia)
```

A regra que faz isso não virar mistério: **o plano mostra, para cada variável, o valor e a origem**
(`{canal: {valor: '@logos', origem: 'selo:logos'}}`). O modo de falha de precedência não é o erro —
é o valor plausível vindo da camada errada, e ele só é pego se estiver escrito na revisão.

### 4.4 `assign_by_selo` substitui `assign_by_team`

```yaml
# antes                        # agora
assign_by_team:                assign_by_selo: true     # ou {selo: '{{selo}}'}
  file: equipes.csv
  key_column: Tarefas
  team: "{{selo}}"
```

O CSV sai do caminho (ele vira **importação**, uma vez, para popular as tabelas de §3.1), e a
origem dos responsáveis passa a ser o registro. `assign_by_team` continua sendo **lido** por
compatibilidade — ele aponta para o selo da variável `team`, e o arquivo `file:` é ignorado com
aviso no plano. Isso é o que permite colar um dos 5 templates de hoje sem editar.

### 4.5 O que a v1 não faz

`kind: container` (folder e space pelo mesmo mecanismo, com `children`/`use:`, validação de ciclo e
profundidade) **fica para depois** — §15. O desenho do v1 §6.3 continua o certo e não precisa ser
refeito; o que muda é a ordem. O mesmo para `from_native`/importar template nativo do ClickUp.

---

## 5. Banco e auditoria

### 5.1 O molde é o `parking`, e ele é mais forte que o do v1

Nada de Postgres, nada de papel de banco, nada em `schemas/`, nada no workflow `Apply Migration` —
e, por consequência, nada a declarar em `deploy/shared/db-access.json`. O arquivo é aplicado **pelo
próprio app no boot**; mudança posterior vai em `schema/alteracoes/AAAA-MM-DD-descricao.sql`
(prefixo de **data**, não `NNN_`, senão o `check-migration-numbering.mjs` reprova).

As regras de forma do `parking`, copiadas porque cada uma existe por um motivo: `STRICT` em toda
tabela (sem isso `INTEGER` aceita `'banana'`); data e hora em `TEXT` com `CHECK ... GLOB`; booleano
em `INTEGER` com `CHECK (x IN (0,1))`; e toda validação produzindo 0 ou 1, porque `CHECK` **passa**
quando a expressão dá `NULL`. Pragmas na abertura: `WAL`, `foreign_keys = ON` (não é default e não
persiste no arquivo), `busy_timeout`, `synchronous = FULL`. `BEGIN IMMEDIATE` nas transações.

A trilha de linha é **gerada**, não escrita: `lib/trilha.ts` do `parking`, copiado, monta por tabela
os cinco gatilhos (exige-autor no `INSERT` e no `UPDATE`, recusa de `DELETE`, trilha nos dois) lendo
`pragma_table_info` — tabela nova e coluna nova entram na trilha sozinhas. O autor chega por
`audit_ator()`, função registrada na abertura do arquivo, que lê o `AsyncLocalStorage` de
`api/src/lib/autoria.ts`; **escrita sem autor é recusada pelo banco** (modo `exige`, issue
#4447).

> **O que de fato precisa ser reescrito de `@barca/backend-shared/autoria`: a metade pequena.** O
> arquivo lá tem 254 linhas, e a maior parte é **Postgres** — o carimbo `/* ator=… */` no fim da
> consulta (padrão sqlcommenter), o patch em `Client.prototype.query` e o contorno do PgBouncer em
> modo transação. Nada disso se aplica a um arquivo SQLite aberto pelo `node:sqlite`: o `parking`
> usa só `comAutor`, `comAutorSeNenhum`, `autoriaAtual` e `middlewareDeAutoria`, que são
> `AsyncLocalStorage` puro — cerca de 30 linhas. E o resultado é **melhor** que o original: não há
> variável de sessão nem pool, então autor obsoleto é impossível, não improvável. Efeito colateral que é uma qualidade: quem abrir o arquivo com o `sqlite3` do sistema não
consegue escrever. E `exigeTrilhaEmTodaTabela()` **aborta o boot** e reprova o `/api/health` se
faltar um gatilho.

### 5.2 Três coisas que a trilha de linha não cobre — e são o pedido

"Uma auditoria mais completa, quem tomou ações, quando" não é satisfeito pela trilha de linha, e
vale ser explícito sobre o porquê: **criar uma lista no ClickUp não muda linha nenhuma neste
banco.** A trilha veria o cadastro do template e não veria a estrutura criada. Então:

**1. `execucoes` — uma linha por `planejar`/`aplicar`.** Ator, porta (`mcp` | `web`), template e
versão, selo, as variáveis resolvidas **com a origem de cada uma** (§4.3), `plan_hash`, destino,
`dry_run`, a impressão digital do token usado, status
(`planejada`|`aplicando`|`concluida`|`parcial`|`falhou`) e os dois instantes.

**2. `execucao_itens` — uma linha por chamada de escrita ao ClickUp.** Sequência, verbo, caminho,
resumo do corpo, status HTTP, **o id que o ClickUp devolveu**, duração e erro. Esta tabela é o que
torna uma criação pela metade *limpável*: a API do ClickUp não tem transação, então estrutura
parcial é um estado possível, e o v1 já decidiu que ela fica **visível e não é apagada
automaticamente** (apagar coisa por conta própria é pior que deixar lixo visível). Com os ids
gravados item a item, inclusive em caso de erro, a limpeza manual deixa de ser arqueologia.

**3. `chamadas` — uma linha por invocação de ferramenta/rota.** Ator, ferramenta, duração,
`ok`/`erro`. Barato, e é o que responde "quem usou isso, quando" para as leituras (`arvore`,
`membros`) que não escrevem nada. Com retenção declarada (90 dias) e um `DELETE` que é a **única**
exceção à regra de não apagar — declarada no schema, com o motivo, porque exceção não declarada é
como a regra morre.

As três são **append-only** pelos mesmos dois gatilhos escritos à mão que o `parking` usa em
`audit_log` (`sem_update`, `sem_delete`; em `chamadas`, só `sem_update`). Isso não é imutabilidade
por papel — um `DROP TRIGGER` desfaz, e o SQLite não tem como dar mais que isso. O que compra é que
reescrever a auditoria deixa de ser possível **por acidente**.

### 5.3 O cofre de token, e a armadilha que ele cria na trilha

```sql
CREATE TABLE clickup_tokens (
  email       TEXT PRIMARY KEY CHECK (email = lower(email)),
  ciphertext  BLOB NOT NULL, iv BLOB NOT NULL, tag BLOB NOT NULL,
  key_version INTEGER NOT NULL,
  fingerprint TEXT NOT NULL,            -- 12 hex de sha256(token): audita sem guardar o valor
  created_at  TEXT NOT NULL, last_used_at TEXT, revoked_at TEXT, revoked_by TEXT
) STRICT;
```

> **A armadilha, e ela é fácil de não ver.** O gerador de trilha copia **todas** as colunas da
> tabela para `audit_log` como `json_object(...)`. Anexar a trilha a `clickup_tokens` colocaria o
> `ciphertext` de todo token, de todas as versões, dentro de uma tabela **append-only que ninguém
> pode limpar** — e, no dia em que a chave vazar, o histórico inteiro está lá, não só o token atual.
>
> Então `clickup_tokens` entra na lista `SEM_TRILHA` (com `audit_log`, `schema_migrations` e
> `credenciais_locais`, §5.4), e
> ganha trilha **própria e escrita à mão**: `token_eventos (at, ator, evento, fingerprint)`, com
> `evento IN ('cadastrado','trocado','revogado','usado')` e **nenhuma coluna de valor**. A lista de
> exceções é constante nomeada com o motivo no comentário, e a guarda de boot a recebe
> explicitamente — exceção silenciosa passaria no `exigeTrilhaEmTodaTabela` sem ninguém notar.
>
> Dois testes guardam isso, e eles são baratos: nenhuma linha de `audit_log` com
> `tabela = 'clickup_tokens'`, e nenhuma linha de `audit_log`, `execucoes`, `execucao_itens` ou do
> log do `pino` contendo a substring `pk_`.

A chave de cifra vem de env (`CLICKUP_TOKEN_KEY`, 32 bytes em base64) e **o boot aborta sem ela** —
nunca um default, nunca um "guarda em claro por enquanto". `key_version` existe para rotação: a
chave nova cifra as escritas novas, a antiga ainda decifra as velhas, e a rotação termina quando
todas as linhas subiram de versão.

### 5.4 As credenciais locais, e a mesma armadilha de novo

O provider `local` (§2.4) guarda um segredo — e a armadilha de §5.3 **repete**, o que é a prova de
que ela é padrão e não caso isolado: anexar a trilha derivada a uma tabela com `senha_hash` copiaria
todo hash histórico para dentro de uma tabela append-only que ninguém pode limpar. Hash não é token,
mas guardar a série inteira deles de graça não tem defesa.

Então a identidade e a credencial ficam **separadas**:

```sql
-- Identidade: trilha derivada normal (quem criou a conta, quem desativou, quando).
CREATE TABLE usuarios_locais (
  email        TEXT PRIMARY KEY CHECK (email = lower(email)),
  name         TEXT,
  must_change  INTEGER NOT NULL DEFAULT 1 CHECK (must_change IN (0,1)),
  created_by   TEXT NOT NULL, created_at TEXT NOT NULL,
  disabled_at  TEXT, disabled_by TEXT, last_login_at TEXT
) STRICT;

-- Credencial: FORA da trilha derivada, como o cofre de token.
CREATE TABLE credenciais_locais (
  email        TEXT PRIMARY KEY REFERENCES usuarios_locais(email),
  senha_hash   BLOB NOT NULL, salt BLOB NOT NULL,
  scrypt_n     INTEGER NOT NULL, scrypt_r INTEGER NOT NULL, scrypt_p INTEGER NOT NULL,
  trocada_em   TEXT NOT NULL,
  falhas       INTEGER NOT NULL DEFAULT 0, locked_until TEXT
) STRICT;

-- A trilha dela, sem nenhuma coluna de valor.
CREATE TABLE credencial_eventos (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL, ator TEXT NOT NULL,
  email TEXT NOT NULL,
  evento TEXT NOT NULL CHECK (evento IN ('criada','trocada','falhou','travada','desativada'))
) STRICT;
```

Os parâmetros do `scrypt` moram na linha de propósito: subir o custo depois vira reescrever o hash
no próximo login bem-sucedido, sem invalidar senha de ninguém. E `falhas`/`locked_until` ficam na
tabela da credencial, não na da identidade, porque é escrita a cada tentativa errada — e não há
razão para uma tentativa de login gerar linha de trilha de identidade.

### 5.5 Backup, que é a dívida que o `parking` registra

O arquivo SQLite **não é coberto pelo pgBackRest**. O `parking` tem um script de backup com cron
para o R2 e, em 21/10, ele ainda não estava instalado na VPS — e é isso que impede considerar o app
pronto. Aqui o mesmo script é **passo de entrega da fase 0**, não item de "depois": disco perdido é
cadastro, cofre e auditoria perdidos. `VACUUM INTO` (não `cp`): com WAL, o `.db` sozinho está
incompleto.

---

## 6. Autenticação e papéis

| Papel | Pode |
|---|---|
| `user` | Cadastrar o próprio token; `planejar`; `aplicar` dentro da allowlist, **com o próprio token**; ver o próprio histórico |
| `admin` | Editar selos e templates; ver o histórico de todos; emitir e revogar as **próprias** chaves `cuk_`; conceder `admin` |
| `super` (`admins.is_super = 1`) | **Revogar** `admin`, promover/rebaixar `super`, mudar a allowlist de destino |

**Quem é `user` depende do provider, e é a única diferença de comportamento visível na troca:** com
`local`, a pessoa existe porque um `admin` criou a conta (não há auto-cadastro, §2.4); com `google`,
qualquer conta `@barca.cc` entra e nasce `user`. Os papéis, as permissões e todo o resto são os
mesmos nos dois — a diferença é só o portão.

A razão de três papéis e não dois é a do `parking`, e ela é sobre reversibilidade, não hierarquia:
conceder a mais o grupo desfaz; revogar a mais, a pessoa revogada **não** desfaz — ela perdeu, no
mesmo gesto, a tela onde o conserto mora. `is_super` é **coluna da mesma linha**, não tabela nova, e
o buraco a vigiar não é o `DELETE`: é o `POST` de reconcessão, que sem `isSuper` rebaixaria em
silêncio.

O que o papel **não** controla é permissão no ClickUp: lá vale o que o token da pessoa pode. Um
`admin` daqui sem acesso ao space recebe `401` do ClickUp, e está certo — a allowlist (§7) é segunda
linha, não a única.

---

## 7. Guardrails

Em ordem de importância, e todos em código, não em parágrafo de documentação:

1. **O token nunca entra no contexto do modelo.** Não existe ferramenta que o receba ou devolva
   (§2.2). `meu_acesso` responde impressão digital. O `pino` nunca recebe o objeto de token.
2. **Allowlist de destino de escrita.** `CLICKUP_WRITE_SCOPE=space:90177957205,folder:...`. Toda
   escrita resolve o destino **até o space** e recusa fora da lista. **Sem a env, o padrão é só o
   space de testes `90177957205`** — produção exige configuração explícita, e mudá-la é de `super`.
3. **`plan_hash` obrigatório, amarrado ao ator e ao token.** `aplicar` só aceita hash devolvido por
   `planejar`, recalcula o plano e exige hash igual. O hash entra na `execucoes`. Amarrar ao ator e
   à impressão digital fecha o caso em que uma pessoa aplica o plano que outra revisou — com tokens
   por pessoa, os dois planos poderiam nem ver o mesmo workspace.
4. **`dry_run: true` por padrão**, com `confirmar: true` separado. Dois campos de propósito: um diz
   "não é simulação", o outro diz "eu quis isso".
5. **Balde por token, não global**, a ~85/min sustentados contra o teto de 100 (§8.7), com os
   cabeçalhos `X-RateLimit-*` como autoridade acima da nossa contagem — o mesmo token é usado pela
   CLI e pelo dashboard. Sem ficha, a chamada **espera** em vez de falhar. Toda a consequência
   disso para a experiência da execução está em §8.
6. **Validação inteira antes da primeira escrita**: selo existe e está íntegro (§3.3), todo `use:`
   resolve, toda variável obrigatória tem valor, todo responsável tem id vivo. É o comportamento do
   `resolve_users` de hoje — falhar com a lista completa de problemas, não com o primeiro.
7. **Erro esperado é frase em pt-BR**, não stack trace (o `CucliError`, portado).

---

## 8. A restrição que dita a execução: 100 req/min por token

**A API do ClickUp aceita 100 requisições por minuto por token.** Não é detalhe de implementação: é
**o recurso mais escasso do produto**, e é o que decide quanto tempo uma criação leva, como ela é
mostrada, e o que acontece quando ela falha no meio. Nem CPU, nem latência de rede, nem SQLite
chegam perto de importar tanto.

### 8.1 O que isso custa nos templates reais

A API v2 cria **uma tarefa por requisição** — não há criação em lote. Então o custo de um template é
o tamanho do que ele cria, e isso dá para contar antes de rodar:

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
| O mesmo para os 5 selos, com **um** token | ~850 | **~10 min** |
| O mesmo para os 5 selos, 5 pessoas, 5 tokens | ~850 | **~2 min** (§8.9) |

A conta é reprodutível: número de tarefas do plano + 1 por lista + 1 se houver `statuses` + 1 por
campo criado + 1 por conferência de campo herdado. É isso que §8.2 manda imprimir.

### 8.2 O plano diz o custo — a ideia mais barata e a que muda mais

O plano já existe e já é revisado antes de escrever (§7.3). Ele passa a trazer:

```
custo: { requisicoes: 129, estimativa: '1m31s', teto_por_minuto: 85,
         observacao: 'o mesmo token é usado pela CLI e pelo dashboard; pode levar mais' }
```

Isso transforma a espera de **opaca em prevista**: a pessoa (e o modelo) vê "129 requisições, ~1min31"
antes de confirmar, em vez de descobrir no meio. E dá o número com que se decide o óbvio — aplicar um
selo agora e os outros quatro depois, em vez de disparar 850 requisições sem saber.

### 8.3 Concorrência não compra throughput acima do teto

A dependência real é a do `cucli`: subtarefa só existe depois do `id` do pai, então a criação é
**nível a nível**, com `Promise.all` por nível e um semáforo. A tentação é subir o número de
trabalhadores — e **acima de ~3 requisições em voo isso não acrescenta nada**, porque o teto é de
requisições por minuto, não de conexões simultâneas. Paralelismo aqui só esconde a latência da
primeira resposta; depois disso o balde é o gargalo. Concorrência passa a ser
`min(trabalhadores, fichas disponíveis)`, e o número de trabalhadores deixa de ser o botão que
alguém gira esperando melhora.

### 8.4 `aplicar` não pode ser uma chamada que bloqueia

Uma execução de 10 minutos não cabe no tempo de resposta de um cliente MCP nem de um navegador. Por
isso **`aplicar` devolve na hora um `execucao_id`** e a aplicação segue em segundo plano:

- **MCP**: `status_execucao(execucao_id)` responde `47/129, 2 erros, ~1min restante`. O protocolo tem
  notificação de progresso, e usá-la quando o cliente suportar é bom — mas o desenho **não depende**
  dela: o caminho que sempre funciona é a ferramenta de status.
- **Web**: a tela faz *poll* de `GET /api/execucoes/:id` a cada 2 s — o dado está no SQLite local,
  então custa nada e não gasta ficha do ClickUp.
- A barra de progresso conta **requisições**, não tarefas: é a unidade que corresponde ao tempo real.

### 8.5 Retomada, que é o que torna 10 minutos tolerável

Se a execução morre na requisição 400 — 429 em sequência, token revogado, container reiniciado — a
pessoa **não** pode ter de refazer tudo, e o ClickUp não tem transação para desfazer.

A `execucao_itens` (§5.2) já grava cada escrita com o id devolvido. Falta uma coisa para fechar:
**cada nó do plano recebe um `node_id` estável** (caminho tipo `list/task[12]/sub[2]`), gravado no
item. Com isso, `retomar_execucao` replaneja, confere o que já tem `clickup_id` para aquele `node_id`
e **pula** — continua de onde parou, sem duplicar. É também o que torna a limpeza manual possível
quando a retomada não é desejada.

### 8.6 Fila de um escritor por token

Duas execuções da mesma pessoa ao mesmo tempo dividem o mesmo teto: as duas ficam lentas e nenhuma
estimativa vale. Então **uma execução ativa por token**, com a seguinte na fila e dizendo o que está
esperando ("atrás de uma execução de ~2min"). É uma linha de trava no SQLite e um campo de posição —
barato, e remove a pior experiência possível, que é duas barras de progresso travando uma à outra.

### 8.7 O balde é estimativa; os cabeçalhos são a verdade

O balde local roda a ~85/min sustentados (reserva de ~15 para leitura, para que um `aplicar` longo
não deixe a tela da mesma pessoa sem resposta), e **sem ficha a chamada espera em vez de falhar** —
regra herdada do `cota.py` do `cucli`.

Mas o balde **não sabe de tudo**: o mesmo token `pk_` é usado pela CLI do `cucli` e pela
sincronização do dashboard Python (165–183 s de varredura). Então toda resposta é lida: o
`X-RateLimit-Remaining` **rebaixa** o balde quando vem menor que a nossa conta, e o `429` espera até
o `X-RateLimit-Reset`, clampado entre 1 e 60 s. A autoridade é o servidor, não a nossa contagem.

### 8.8 Repetir uma criação não é de graça — nem seguro

O `cucli` repete até 3 vezes em erro de rede e 5xx. Para **criação**, repetir cegamente pode
duplicar tarefa: um `POST /task` que estourou o tempo pode ter sido aceito. Então: `GET` e `PUT`
repetem; `POST` de criação que falha por tempo/5xx marca o item como `incerto`, e a retomada (§8.5)
reconcilia com **uma** leitura da lista antes de decidir criar. Uma requisição a mais no caso
incerto, em troca de nunca duplicar.

### 8.9 A boa notícia: token por pessoa multiplica o orçamento

O teto é **por token**. Como cada pessoa informa o seu (§2.2), o que no desenho do v1 era um gargalo
compartilhado de 100/min para o serviço inteiro passa a ser **100/min por pessoa**: cinco pessoas
aplicando cinco selos terminam em ~2 min o que um token só levaria ~10. É um ganho de desempenho que
cai no colo da decisão que já havia sido tomada por outro motivo (auditoria e autoria), e vale
registrar porque é um argumento a mais para não voltar ao token de serviço.

O que **não** se ganha: duas pessoas não aceleram **uma** execução — o token é um só por execução,
por desenho (quem aplica é quem assina).

### 8.10 Gastar menos, em vez de esperar melhor

| Economia | Quanto vale |
|---|---|
| Membros em cache (§3.3), não um `GET /team` por plano | 1 requisição por execução, e tira a resolução do caminho de escrita |
| Status num `PUT /list/{id}` com `override_statuses` | 1 em vez de 1 por status — é o endpoint não documentado que o `cucli` já usa |
| Reusar campo herdado por nome normalizado (`_ensure_fields`) | evita criar duplicado, e economiza 1 por campo já existente |
| Destino vindo de `selos.default_space_id`, sem varrer a árvore | a `arvore` é para o humano decidir, não para o plano descobrir |
| Não reler o que o plano já sabe | o plano é resolvido **antes**, sem rede (§3.2) |

**O experimento que pode valer muito, e que precisa ser medido antes de ser adotado:** o ClickUp
cria uma lista inteira a partir de **template nativo** em **uma** requisição
(`POST /folder/{id}/list_template/{template_id}`). Para `posts-instagram` isso seria 129 → 1 + os
ajustes. A dúvida é justamente os ajustes: as 124 tarefas nasceriam sem as datas por dia e sem os
responsáveis do selo, e corrigi-las é um `PUT` por tarefa — o que devolveria o custo inteiro. Vale
**medir** num mês real antes de qualquer decisão; o YAML continua a fonte da verdade (§15), e a v1
não depende disso.

E a resposta estrutural para o volume mensal é a que já está fora de escopo: **rotina noturna**
(§15), que espalha 850 requisições por uma janela em que ninguém espera.

---

## 9. Onde mora, com que stack, e com que restrições

### 9.1 D7: repo próprio, e o que entra junto

`/home/lucas/clickup_mcp`, repo próprio, TypeScript. O que o monorepo dava de graça passa a ser
trabalho declarado — e vale dimensioná-lo, porque "seguir as convenções do `barca-db`" sem o
monorepo é exatamente isto:

| O que vinha do monorepo | O que entra aqui | Tamanho |
|---|---|---|
| Sessão e papéis com as travas certas | cópia de `jwt.ts`, `cookies.ts`, `viewer.ts` do `parking` — a metade provider-independente (§2.1) | ~200 linhas, nenhuma dependência nova além de `jsonwebtoken` |
| SSO do Google, **quando o provider `google` entrar** (fase 3b) | cópia de `googleSso.ts` e `ssoLocal.ts` | ~400 linhas, zero dependência nova (§2.4) |
| Autenticação local, agora | `scrypt` do `node:crypto` + as três tabelas de §5.4 | pequeno, zero dependência nova |
| `@barca/backend-shared` | `api/src/lib/`: `autoria`, `logger`, `loadEnv`, `metrics`, `gracefulShutdown` — os cinco módulos que o `parking` realmente importa, agora como arquivo local | 536 linhas lá, **menos** aqui: de `autoria.ts` só a parte de `AsyncLocalStorage` (~30 das 254; o resto é Postgres, §5.1) |
| `@barca/design-tokens` | tokens próprios `--cu-*` em `frontend/src/index.css` | pequeno, e §9.4 tem a armadilha |
| Deploy, Caddy, `.env` da VPS, secrets, backup | workflow próprio no molde do `deploy-parking.yml` | §9.5 |
| `fast-gates`, fronteiras de import, `master-protection` | `scripts/` + CI próprio + branch protection | §9.3 |
| Migration, papel de banco, `db-access.json` | **nada**: o dado é SQLite, como o `parking` provou | zero |

A última linha é a que torna o repo próprio defensável: o gate mais caro do monorepo (`audit.anexa`
em tabela nova, `Apply Migration`, `db-access.json`) **nunca alcançaria** este produto, porque não
há tabela em Postgres. O que se perde ao sair é infraestrutura copiável; o que se perderia ao entrar
era menos, mas o pedido é explícito e o custo está acima, medido.

**O risco real do repo próprio não é nenhum dos itens da tabela: é a deriva silenciosa.** Arquivo
copiado não recebe a correção que o original receber. Mitigação, e ela é barata: cada arquivo
copiado leva no cabeçalho `origem: barca-db apps/parking/api/src/lib/googleSso.ts @ 23/10/2026`, e
`docs/copias.md` lista os 10 arquivos com origem e data. Reconferir é um `diff` quando algo mudar
lá, não uma arqueologia.

### 9.2 Stack (versões conferidas no `barca-db` em 23/10/2026, não chutadas)

| Item | Versão | De onde |
|---|---|---|
| Node | `>=22.22.0` | `engines` da raiz do `barca-db` |
| pnpm | `11.7.0`, com workspace mínimo de dois pacotes (`api`, `frontend`) — é o que o `parking` é | `packageManager` da raiz |
| TypeScript | `^7.0.2` | 32 dos 33 `package.json` do `barca-db` |
| Express | `^5.2.1` + `express-rate-limit ^8.5.2` | `parking/api` |
| Banco | `node:sqlite` (`DatabaseSync`) — **módulo embutido, zero dependência** | `parking/api/src/db.ts` |
| Validação | `zod ~4.3.6` | `parking`, `slack-bot` |
| Log | `pino ^10.3.1` + `pino-pretty ^13.1.3` | `parking` |
| JWT | `jsonwebtoken ^9.0.2` | `parking` |
| Teste | `vitest ^4.1.11` (+ `supertest ^7.2.2` na API) | `parking` |
| Lint / formato | `oxlint` / `biome` — config única na raiz do repo | `.oxlintrc.json`, `biome.json` |
| Frontend | React `^19.2.7`, Vite `^8.1.0`, `@testing-library/react` | `parking/frontend` |
| MCP | `@modelcontextprotocol/sdk ^1.29.0` | `slack-bot` |
| YAML | `yaml` (npm) — **não** `js-yaml`: tem Document API e preserva comentário e âncora | §4.1 |
| HTTP | `fetch` nativo, um único ponto de acesso (`api/src/core/clickup/client.ts`) | regra do `cucli` |

Nenhum `axios`, nenhum ORM, nenhum `cookie-parser` (ler um cookie são seis linhas, e `res.cookie()`
é do próprio Express), nenhuma biblioteca de IdP (§2.4). Dependência nova passa pelo ritual de
§9.3.

### 9.3 As restrições do `barca-db`, copiadas — e quem as impõe aqui

O monorepo impõe por CI (`fast-gates.yml` com ~20 guardas, `check-import-boundaries.mjs`,
`master-protection` com checks obrigatórios). Nada disso atravessa a fronteira sozinho. Então cada
restrição que vale aqui vem com **a guarda que a torna verdadeira** — restrição sem guarda é
parágrafo, e parágrafo é como a regra morre:

| Restrição | Guarda neste repo |
|---|---|
| **Toda escrita tem autor** (issue #4447), modo `exige` | Gatilhos gerados por `trilha.ts` recusam escrita com `audit_ator() IS NULL`; o boot aborta se faltar algum; teste da suíte. **É mais forte que o gate do monorepo**, que lê texto de `.sql` e acredita — aqui o teste executa o schema e verifica |
| **Tabela nova entra na trilha** | `exigeTrilhaEmTodaTabela()` no boot **e** no `/api/health`; a lista de exceções é constante nomeada com o motivo (`audit_log`, `schema_migrations`, `clickup_tokens`, `credenciais_locais` — §5.3 e §5.4) |
| **Não há `DELETE`**: desativar ou carimbar data | Gatilho `<t>_sem_delete` por tabela. Exceção única: a retenção de `chamadas` (§5.2), declarada no `schema.sql` com o motivo |
| **Fronteira de import** — aqui ela é uma só, e é a que vale | `scripts/check-core-sem-io.mjs` + teste: `api/src/core/` não importa `express`, não usa `console.*`/`process.exit` e não importa de `routes/`, `mcp/` nem `middleware/`. No monorepo isso era topologia de pacote; com o núcleo dentro do `api/` é verificação — e é a mesma que o `cucli` já tem |
| **Migration com prefixo de data, não `NNN_`** | `scripts/check-migration-numbering.mjs`, copiado. O schema é aplicado pelo app no boot; mudança vai em `alteracoes/AAAA-MM-DD-descricao.sql` |
| **Dependência nova tem justificativa** (incidente de supply-chain de 20/08/2026, skill `/verify-dependency`) | Linha em `docs/dependencias.md` com motivo, alternativa descartada e data; `check-deprecated-deps.mjs` copiado; lockfile commitado e `--frozen-lockfile` no CI |
| **Segredo nunca no `.env.example`** (ele é rastreado pelo git) | `scripts/check-env-example.mjs`: reprova valor que pareça `pk_…`, `GOCSPX-…` ou chave de 32 bytes em base64 |
| **Teste nunca toca dado de produção** (dois quase-incidentes no `barca-db`, 24/07 e 25/07) | O caminho do banco nos testes é arquivo temporário por teste, e o bootstrap **recusa** caminho fora de `tmp`. Aqui é mais fácil que lá: não há host remoto a confundir |
| **Antes de query destrutiva em produção, mostrar e pedir confirmação** | `CLAUDE.md` do repo. É regra de operação, não de código — e está escrita como tal |
| **Prosa em PT-BR, identificador em inglês, sem os dois idiomas no mesmo arquivo** | Revisão + `CLAUDE.md`. Honestamente: **não tem guarda automática**, nem lá tem. §9.4 |
| **Checks obrigatórios para mergear** (o análogo mínimo do `master-protection`) | Branch protection no `master` com: `typecheck`, `lint`, `test`, `check:core` e as guardas acima |
| **Contexto de agente no repo** (o "piso de contexto por app") | `CLAUDE.md` próprio, no estilo do `apps/parking/CLAUDE.md`: "quando ler este arquivo", o que **não** se deduz do código, e as armadilhas. Entrega da fase 0, não depois |

O que **não** é copiado, e por quê: inventário de superfície (`generate-repo-surface.mjs`),
piso de contexto por app, route registry, drift de migration e os gates de domínio fiscal — todos
existem para um monorepo de 17 apps com Postgres compartilhado. Aqui não há o que inventariar.

### 9.4 Idioma e tema

**Prosa em PT-BR, identificador em inglês, e nunca os dois idiomas misturados no mesmo arquivo.** A
exceção herdada do `slack-bot`: **nome de ferramenta MCP é prosa**, porque é o que o modelo lê para
decidir — `applyTemplate()` em TS, `aplicar_template` como ferramenta. Commit, doc e comentário em
pt-BR.

No tema, a lição do `parking` vale mesmo sem o pacote: `var()` sem fallback de token inexistente cai
em `initial` (foi por isso que o texto de erro saía preto lá). Como aqui não há `@barca/design-tokens`
para divergir, os tokens nascem próprios e com prefixo próprio — `--cu-*` — e nenhum `--barca-*` é
definido, para que colar um bloco de CSS de outro app do grupo não produza um token que *parece* ser
do tema e não é.

### 9.5 Deploy, env e segredo

No molde do `deploy-parking.yml`, mas no CI deste repo: build dos dois pacotes, produção no push do
`master`, Caddy em **`clickup.barca.cc`**, `/api` e `/` na mesma origem (é o que permite cookie
`SameSite=Lax` sem `Domain`, §2.1). **Uma réplica, sempre** — dois containers no mesmo arquivo
SQLite é corrupção, não lentidão. Container como uid 1000, diretório do dado `700`.

| Segredo | Como chega |
|---|---|
| `CLICKUP_BOOTSTRAP_PASSWORD` (provider `local`) | GitHub secret → `.env` da VPS; lida **só no primeiro boot**, depois sai (§2.4) |
| `CLICKUP_GOOGLE_CLIENT_ID` / `_SECRET` (só na fase 3b) | GitHub secrets → `.env` da VPS por workflow. **Nunca** no `.env.example` |
| `CLICKUP_JWT_SECRET` | Nasce na VPS no primeiro deploy, como o do `parking` |
| `CLICKUP_TOKEN_KEY` (32 bytes base64, cifra do cofre) | Idem, e **o boot aborta sem ela** (§5.3) |
| `CLICKUP_WRITE_SCOPE` | `.env` da VPS; sem ela, só o space de testes (§7.2) |

`/api/health` **reconfere trilha e pragmas** e derruba o deploy em vez de subir verde. O backup
(`VACUUM INTO` + cron → R2) é **passo de entrega da fase 0**, não item de depois (§5.4).

---

## 10. Superfície: teremos REST?

**Sim — três, e a distinção entre elas é o que evita o erro de tratar as três como a mesma coisa.**
Uma é interna e nasce na fase 0; uma é contrato e só nasce quando houver consumidor; e uma não vai
existir. O que não muda: **a mesma função do `core/` por baixo de todas as portas**, e `dry_run`
padrão `true` em tudo que escreve.

| Porta | Quem usa | Credencial | É contrato? |
|---|---|---|---|
| **MCP** `/mcp` | o agente | chave `cuk_` | sim, mas o contrato é o do protocolo |
| **REST interna** `/api/*` | a SPA deste app | sessão em cookie | **não** — muda junto com a tela |
| **REST pública de leitura** `/v1/*` | dashboard, serviço externo | chave `cuk_` escopo `ler` | **sim** — versionada, estável (§11.5, fase 4) |
| ~~REST de escrita para terceiro~~ | — | — | **não vai existir** (§10.4) |

> O v1 dizia "**só MCP** como porta de entrada". Isso ficou para trás no instante em que a
> autenticação de pessoa entrou: login de navegador **é** HTTP, e a tela que guarda o token e edita a
> grade do selo precisa de rotas. O que sobrevive daquela decisão é outra coisa, mais estreita e
> ainda válida — **ninguém escreve no ClickUp por uma API HTTP pública** (§10.4).

### 10.1 MCP (`/mcp`, chave `cuk_`)

| Ferramenta | Escopo | O que faz |
|---|---|---|
| `meu_acesso` | ler | Quem sou eu aqui, se há token e qual a impressão digital. Nunca o valor. |
| `arvore` | ler | `team → space → folder → list` com ids, pelo token da pessoa. Cache curto. |
| `membros` | ler | Membros do workspace, do cache; `atualizar: true` refaz o `GET /team`. |
| `listar_selos` / `ler_selo` | ler | A grade de tarefas × executores, com id **e** nome. |
| `conferir_selos` | ler | A deriva de §3.3: ids que sumiram, nomes que mudaram, linhas vazias. |
| `listar_templates` / `ler_template` | ler | YAML, `vars` com tipo e default, selos permitidos. |
| `planejar` | ler | Plano inteiro (árvore, datas em ms e legíveis, responsáveis por nome, origem de cada variável, qual linha do selo casou com qual tarefa) + `plan_hash` + **o custo em requisições e a estimativa de tempo** (§8.2). |
| `aplicar` | aplicar | Cria. Exige `plan_hash` e `confirmar: true`. **Devolve na hora um `execucao_id`** e segue em segundo plano (§8.4) — uma execução de 10 min não cabe no tempo de resposta de ninguém. |
| `status_execucao` | ler | `47/129 requisições, 2 erros, ~1min restante`, e a posição na fila do token (§8.6). É o caminho que sempre funciona, independente de notificação de progresso. |
| `retomar_execucao` | aplicar | Continua de onde parou, pulando os nós que já têm `clickup_id` (§8.5). Não duplica. |
| `minhas_execucoes` | ler | Histórico com status, `plan_hash`, requisições gastas e ids criados. |
| `adicionar_tarefa_ao_selo` / `remover_tarefa_do_selo` | admin | Linha da grade. Delta, não objeto (§3.4). |
| `atribuir_pessoa` / `desatribuir_pessoa` | admin | Célula da grade. Por id, ou por nome com falha em ambiguidade. |
| `criar_template` / `atualizar_template` | admin | Valida antes de salvar com a **mesma** validação do aplicar: `buildPlan` com `"exemplo"` em cada variável (menos `dia`/`n`, para que uso fora de `repeat` continue dando erro). Template inválido nunca é salvo. |

Sem `excluir_*` e sem nada que **apague** no ClickUp, em nenhuma versão deste escopo.

Leitura de dado para o agente também ganha `resources` além de `tools` — §11.4.

### 10.2 REST interna, da SPA (`/api/*`, sessão em cookie) — fase 0

`/api/auth/*` e `/api/auth/config` (§2.4); `POST|DELETE /api/clickup-token`; `/api/selos*`;
`/api/templates*`; `/api/membros`; `/api/planejar` e `/api/aplicar`; `/api/execucoes` e
`/api/execucoes/:id` (o *poll* de 2 s de §8.4); `/api/chaves` (emitir/revogar `cuk_`);
`/api/admins*`; e `/api/health`, que **reconfere trilha e pragmas** e derruba o deploy em vez de
subir verde.

**Ela não é contrato, e isso é liberdade de propósito.** Mesma origem da SPA (é o que permite cookie
`SameSite=Lax` sem `Domain`, §2.1), sessão em cookie, forma livre para mudar no mesmo commit em que
a tela muda, sem versão e sem promessa a ninguém. É o que o `parking` faz, e é por isso que ele pode
trocar a resposta de `/api/agenda` quando a tela pede.

**O erro a não cometer é deixar um consumidor externo se pendurar nela.** Uma rota que existe para
desenhar uma tela muda de forma a cada ajuste de tela; um dashboard apontado para ela quebra num
commit de frontend, e aí a rota deixa de poder mudar — o app perde a liberdade sem nunca ter
decidido entregá-la. Daí a regra de nome: **`/api/*` é interno, `/v1/*` é contrato.** Dois prefixos,
e a diferença é visível no primeiro `curl`.

### 10.3 REST pública de leitura (`/v1/*`, chave `cuk_` escopo `ler`) — fase 4

Só nasce quando houver consumidor nomeado (§14, questão 2), e nasce com o que torna um contrato
sustentável: `ETag`/`If-None-Match`, cursor opaco, rate limit por chave, views curadas e as duas
travas de §11.6. Os handlers podem ser os mesmos da §10.2 — o que **não** é compartilhado é a
*forma da resposta*, porque é ela que vira promessa.

> Precedente a respeitar se um dia isto for servido atrás do gateway do grupo: no `barca-db`, o
> prefixo público é `/v1/{regiao}/{dominio}` e vem de `@barca/api-routes`, **nunca** escrito à mão —
> há até um check de fronteira para isso. Este repo não entra naquele registro, então usa `/v1/`
> simples e documentado; se entrar, a convenção é a de lá (`docs/shared/api-routing-convention.md`).

### 10.4 O que não vai ter REST: escrita por terceiro

Não existe `POST /v1/aplicar` para serviço externo, em nenhuma fase. Dois motivos, e os dois são do
desenho, não de esforço:

- **precisaria de token de serviço** — e §2.2 decidiu que toda escrita no ClickUp sai do `pk_` de
  uma pessoa, que é o que faz a tarefa nascer com autor de verdade e a auditoria apontar para gente;
- **contornaria a revisão do plano** — `plan_hash` + `confirmar` (§7.3) existem para que ninguém
  escreva sem antes ter um plano revisável na mão. Um serviço chamando `aplicar` por conta própria é
  exatamente o caso que os guardrails existem para impedir.

Quem escreve é **uma pessoa pela tela** ou **um agente pelo MCP, com a chave de uma pessoa**. Quem
quer disparar criação sem humano está pedindo **rotina agendada** (§15), que é outro desenho — com
`occurrence_key`, idempotência por ocorrência e fuso declarado — e não uma rota HTTP.

---

## 11. Exposição de dados: dashboards, IA e serviços externos

A viabilidade **não é a mesma** para tudo que parece "dado deste produto", e a distinção que decide é
uma: **este banco sabe procedência, não estado.** Ele registra o que foi criado, a partir de que
template, por quem, para que selo e a que custo. Ele **não** sabe se a tarefa foi feita, quem está
atrasado, quantas estão abertas — isso é do ClickUp, e quem já lê é o dashboard Python.

### 11.1 Três classes de dado, três viabilidades

| Dado | Dono | Expor é |
|---|---|---|
| **Cadastro** — selos (grade tarefas × executores), templates e versões, membros | aqui | **Fácil.** Pequeno, muda pouco, sem segredo. A rota de leitura já existe para a SPA |
| **Procedência e custo** — `execucoes`, `execucao_itens` (com os ids criados), requisições gastas, autor | aqui, e **só** aqui | **Fácil, com curadoria.** Carrega e-mail (dado pessoal) e, no caso de `audit_log`, o JSON de *todas* as colunas — §11.6 |
| **Estado do trabalho** — progresso, atraso, volume por selo | **ClickUp**; o cache é do dashboard Python | **Não aqui.** §11.2 |

### 11.2 O dashboard de estado do ClickUp não é inviável por esforço — é contrário ao desenho

Dois impedimentos, e nenhum se resolve com código:

1. **Não há de quem usar o token.** Uma varredura de fundo não tem pessoa, e §2.2 decidiu que não
   existe token de serviço — toda chamada ao ClickUp sai do `pk_` de alguém, e é isso que faz a
   auditoria apontar para gente em vez de para um robô. Um sync noturno reintroduziria exatamente a
   credencial que o desenho tirou.
2. **Não há orçamento.** A sincronização completa do dashboard Python leva **165–183 s de
   requisições contínuas** para 11,4 mil tarefas. Contra o teto de 100/min por token (§8), isso é um
   consumidor que **deixaria qualquer `aplicar` sem ficha** — é o cenário de dois consumidores num
   token só que §8.7 descreve, mas agora autoinfligido.

E o argumento final é que **já está feito**: ~1500 linhas em Python, com números conferidos contra o
ClickUp real (11,4 mil tarefas, 27 spaces, cache respondendo em 110–130 ms) e um painel em pé.
Reescrever isso aqui seria trocar código provado por código novo sem ganho — a mesma conclusão do
v1, agora com um motivo a mais.

### 11.3 A composição que sai de graça: procedência × estado

O `execucao_itens` guarda **o id que o ClickUp devolveu** para cada tarefa criada (§5.2). Esse id
**é a chave de junção** com o cache do dashboard Python. Então a pergunta que ninguém consegue
responder hoje — *"do que o template de Posts criou para o Logos em novembro, quanto está feito?"* —
passa a ser respondível **sem uma única requisição nova ao ClickUp**: procedência daqui, estado de
lá, junção pelo id.

A direção importa: **o dashboard consome a leitura daqui**, não o contrário. Ele já tem o estado, o
cache e a tela; o que falta a ele é saber de onde cada tarefa veio. O inverso (puxar o estado para
cá) é reconstruir o sync de §11.2.

### 11.4 Para a IA, a API de leitura já existe e é o MCP

Não se constrói um segundo contrato para o mesmo domínio — é o que o pivô do Python está pagando, e
o v1 já registrou o aviso. Para o agente, expor dado é **acrescentar leitura ao MCP**, não abrir
REST paralela:

- **`resources`, não só `tools`.** O protocolo tem um primitivo para "dado que o modelo lê":
  `clickup-mcp://selos`, `://templates/{slug}`, `://execucoes/2026-11`. São listáveis, cacheáveis e
  não gastam espaço de ferramenta. (Confirmar o suporte a *resource templates* na versão do SDK que
  o pnpm instalar — §2.3 tem a mesma ressalva.)
- **Agregar no servidor, sempre.** Um modelo não precisa de 124 linhas de `execucao_itens`: precisa
  de `resumo_execucoes({mes, selo}) → {execucoes: 5, tarefas: 612, requisicoes: 648, falhas: 0}`.
  Devolver linha crua gasta contexto e piora a resposta. Toda leitura de lista tem teto e cursor, e
  o agregado é o caminho padrão — é a mesma economia de §8, aplicada a contexto em vez de requisição.

### 11.5 Para serviços externos, a credencial já está desenhada

A chave `cuk_` com escopo **`ler`** (§2.3) já é, literalmente, uma credencial de serviço. Então
expor para fora **não é sistema de autenticação novo**: é um escopo que já existe mais algumas rotas
de leitura. O que vem com elas, tudo com desenho já pressionado em outro lugar:

- `ETag` + `If-None-Match` e `Cache-Control` — o contrato de versão do pivô, reduzido ao essencial;
- paginação por `?limit=&cursor=` opaco, idem;
- **rate limit por chave** — e este é *nosso*, não do ClickUp: estas leituras não tocam a API dele,
  então não gastam o orçamento de §8. É uma diferença que vale dizer em voz alta, porque é o que
  torna um dashboard externo inofensivo;
- auditoria de graça: leitura já cai em `chamadas` (§5.2), então "quem consumiu o quê, quando" é
  consulta, não suposição.

| Caminho | Quando vale |
|---|---|
| **Export para o R2** (CSV/Parquet ao lado do backup que já roda) | O consumidor é Metabase/Sheets/Looker e um dia de defasagem serve. Custo quase zero: o `VACUUM INTO` do backup (§5.5) já existe, e um snapshot somente-leitura também tira o consumidor analítico de cima da única réplica |
| **REST de leitura com `cuk_ ler`** | **Recomendado** quando aparecer um consumidor nomeado que precise de dado fresco |
| ~~Empurrar para o cluster analytics do grupo~~ | **Não.** Daria a este container uma credencial de Postgres que §9.1 deliberadamente não tem — a topologia é a garantia. Se o analytics quiser o dado, **ele puxa** a nossa REST com uma chave; isso preserva o desenho e inverte o sentido do acoplamento para o lado certo |

### 11.6 Duas travas que a exposição exige antes de existir

1. **Nenhuma tabela crua, nunca.** `audit_log` guarda `antes`/`depois` como JSON de **todas** as
   colunas da linha — expor a tabela é expor, retroativamente e para sempre (ela é append-only), a
   coluna sensível que alguém acrescentar no ano que vem. Exposição é por **view curada à mão**, com
   lista explícita de colunas, mais uma guarda no espírito de §9.3: **coluna nova em tabela com
   trilha precisa ser classificada** (`exposta` | `interna`) ou o check reprova. É a armadilha de
   §5.3 outra vez, e de novo o conserto é não deixar o automático decidir o que vaza.
2. **E-mail é dado pessoal.** "Quem fez o quê, quando" é dado sobre funcionários. A leitura devolve
   e-mail **só** para chave com escopo explícito; o padrão é o nome de exibição ou um pseudônimo
   estável. Isso se decide antes de a primeira chave existir, não depois.

### 11.7 A resposta curta

| Pergunta | Viabilidade |
|---|---|
| Cadastro e procedência, para pessoa e para a IA | **Já está no escopo.** Nada novo: REST da SPA + ferramentas MCP, com `resumo_*` agregando |
| Procedência para serviço externo / dashboard | **Alta, e pequena** — chave, escopo, cursor, `ETag` e auditoria de leitura já existem; sobra escrever as views e as travas de §11.6. Entra na fase 4, quando houver consumidor nomeado (§14) |
| Estado do trabalho no ClickUp | **Fora daqui** (§11.2). O caminho é o dashboard Python mais a junção de §11.3 — que é, de longe, o melhor retorno das três |

---

## 12. Testes

Regime do `cucli`, mantido: **sem rede e sem token**, cliente ClickUp falso que grava as chamadas, e
relógio falso para rate limit. Regime do `parking`, somado: a suíte roda contra o **schema de
verdade** num arquivo temporário — índices parciais, `CHECK`, gatilhos, modo `exige` e recusa de
`DELETE` todos exercitados. Sem `scriptedDb`: um teste que grava e relê é mais forte que um que casa
a string do SQL.

| Camada | O que cobre |
|---|---|
| **Paridade (o teste que decide o porte)** | Golden files gerados pelo `--dry-run` do `cucli` sobre os 5 templates × 5 selos × um `--start` fixo. O TS exige plano **idêntico**: mesmas datas em ms, mesma ordem, mesmos responsáveis, mesmos `custom_fields` e `statuses`. Os 357 testes do Python deixam de ser código a reaproveitar e passam a ser especificação executável. |
| Núcleo puro | `render`/`names`; `normalize` (`Edicao` ~ `Edição`); `nameMatch` (`Gabriela Leal` ~ `Gabriela de Moraes Leal`, e `Ana` **não** ~ `Mariana`); `_to_ms` ao meio-dia local; `_add_months` limitando ao fim do mês; `repeat` com rebase das subtarefas; `statuses` exigindo `open` primeiro e um `closed`. |
| Precedência de variável | As 5 camadas de §4.3, e a **origem** declarada no plano em cada caso. |
| Selo | Delta não apaga o que não foi enviado; `role` curto recusado; pessoa removida é `removed_at`; deriva detectada e `planejar` recusando. |
| Token e segredo | Boot aborta sem `CLICKUP_TOKEN_KEY`; `key_version` decifra o antigo; **nenhum `pk_` em `audit_log`, em `execucoes`, em `execucao_itens` nem no log**; `clickup_tokens` fora da trilha derivada e com a exceção declarada. |
| Auditoria | `execucoes`/`execucao_itens` gravados inclusive em falha parcial, com os ids criados; append-only recusando `UPDATE`/`DELETE`; escrita sem autor recusada pelo banco. |
| Provider `google` (fase 3b) | A suíte do `parking` copiada: `alg` travado, `aud`/`iss`/`nonce`, `state` de uso único, domínio, e o teste que **falha se alguém voltar a gravar token em JS**. |
| **Orçamento de requisições** (§8) | A conta do plano bate com o número de chamadas que o cliente falso recebeu, nos 5 templates; balde por token com relógio falso; `X-RateLimit-Remaining` menor que a conta local **rebaixa** o balde; 429 espera até o `Reset`; `POST` de criação que estourou tempo **não** é repetido cegamente; retomada pula nó com `clickup_id` e não duplica; segunda execução do mesmo token entra na fila em vez de concorrer. |
| **Autenticação, dos dois lados da abstração** | Provider `local`: `scrypt` com os parâmetros da linha, rehash ao subir o custo, trava em 5 falhas, senha errada e e-mail inexistente respondendo igual, `must_change` barrando o resto do app. Compartilhado: e-mail fora de `@barca.cc` recusado **sem o provider participar**; trocar o provider não muda nenhum teste de sessão, papel, autoria ou cofre — é o que prova a linha de §2.4. |
| Guardrails | Escrita fora da allowlist recusada; `aplicar` sem `plan_hash` recusado; `plan_hash` de outro ator recusado; balde por token com relógio falso; 429 esperando até o `X-RateLimit-Reset`. |
| Integração real | **Manual, atrás de flag**, só no space `90177957205`, apagando o que criar. Inclui o contrato dos dois endpoints não documentados (`override_statuses` no `PUT /list/{id}`, `POST /list/{id}/field`), verificados em 19/10/2026. |

---

## 13. Fases

Cada fase é uma branch com critério de pronto.

| Fase | Entrega | Pronto quando |
|---|---|---|
| **0 — Fundação** | Repo no formato de app (`api/` + `frontend/`), TS 7, oxlint/biome/vitest, as cópias em `api/src/lib/` (os 5 módulos do `backend-shared` + `jwt`/`cookies`/`viewer` do `parking`), as guardas de §9.3 no CI com branch protection, `CLAUDE.md` do repo e `docs/copias.md`. App: Express + SQLite (`node:sqlite`), `schema.sql`, trilha derivada, `exigeTrilhaEmTodaTabela` no boot e no `/api/health`, `AuthProvider` com o provider **`local`** (§2.4: `scrypt`, sem auto-cadastro, troca obrigatória, trava por conta) + sessão em cookie `httpOnly`, `GET /api/auth/config`, `admins` com `is_super`, SPA com login desenhado a partir do `config`, deploy em `clickup.barca.cc` e **o script de backup instalado**. | O primeiro `super` entra com a provisória e é obrigado a trocá-la; conta de fora de `@barca.cc` é recusada **na camada compartilhada**, não no provider; `/api/health` reprova se faltar gatilho ou pragma; escrita sem autor é recusada **pelo banco** num teste; a guarda do núcleo reprova um `import express` em `api/src/core/`; backup roda no cron e o arquivo chega ao R2. |
| **1 — Selo** | `clickup_members` + `GET /team`; `selos`/`selo_roles`/`selo_assignees`; importação do `equipes.csv` (7 linhas × 5 selos); tela da grade com seletor de membros; deltas; `conferir_selos`. | A grade dos 5 selos está no banco com **id e nome**; adicionar e remover tarefa e pessoa funciona pela tela e deixa linha de trilha com autor; pessoa fora do workspace aparece em `conferir_selos`. |
| **2 — Templates e plano** | Porte de `placeholders`, `assignments`, `buildPlan` (`repeat`, `due_in_months`, `statuses`, `custom_fields`, `checklists`, `subtasks`); `templates` + `template_versions`; `vars` tipadas; precedência de §4.3; `assign_by_selo` e a leitura compatível de `assign_by_team`; importar os 5 YAML. | Os 5 templates × 5 selos produzem plano **idêntico** ao `--dry-run` do `cucli` (golden); o plano mostra origem de cada variável e qual linha casou com qual tarefa; template inválido não é salvo. |
| **3 — Token, aplicar e MCP** | Cofre de token (cifra, impressão digital, `token_eventos`); cliente ClickUp em TS com retry/429/paginação e balde por token; `planejar` com **custo e estimativa** (§8.2); `aplicar` **assíncrono** com `execucao_id`, fila por token, `status_execucao` e `retomar_execucao` (§8.4–§8.6); `plan_hash` e allowlist; `execucoes`/`execucao_itens` com `node_id`; chaves `cuk_`; **`/mcp` em Streamable HTTP** com a superfície de §10. | Uma lista real criada no space de testes **pelo token de uma pessoa**, e apagada; aplicar sem `plan_hash`, fora da allowlist ou sem token é recusado com frase; a execução está na auditoria com ator, token (impressão digital), requisições gastas e ids; **matar o processo no meio de um `posts-instagram` e retomar não duplica nenhuma tarefa**; um cliente MCP acopla com a chave e roda `planejar` → `aplicar`. |
| **3b — Provider `google`** | `googleSso.ts` + `ssoLocal.ts` copiados; client `Internal` no projeto da organização; `CLICKUP_AUTH_PROVIDER=google`; credenciais locais desativadas (não apagadas). **Nenhuma linha de sessão, papel, autoria, cofre ou execução muda** — se mudar, a abstração de §2.4 estava no lugar errado. | Entra com conta `@barca.cc` sem senha nossa; a suíte do `parking` passa (`alg` travado, `aud`/`iss`/`nonce`, `state` de uso único, domínio, e o teste que falha se alguém gravar token em JS); o histórico anterior continua apontando para as mesmas pessoas, com `provider` distinguindo antes e depois. |
| **4 — Depois** | §11.5 (REST de leitura com `cuk_ ler`, views curadas, `ETag`, cursor, a guarda de coluna classificada) quando houver consumidor nomeado; §15: `kind: container` (folder/space), rotinas agendadas com `occurrence_key`, OAuth 2.1 na porta do MCP, importar template nativo. | Cada um com gatilho próprio, nenhum presente hoje. |

As fases 0–3 entregam o `novo_escopo.md` inteiro. A 1 vem antes da 2 de propósito: o template de
hoje **depende** da grade do selo (`assign_by_team`), e portar o motor de plano sem ter de onde
tirar os responsáveis significaria escrever um stub e depois trocá-lo.

---

## 14. Questões em aberto

**Resolvidas em 23/10/2026:** D7 (repo próprio, TypeScript, com as restrições do `barca-db` copiadas
e com guarda própria — §9.1 e §9.3); D9 (autenticação abstraída, `local` primeiro — §2.4); e a cota
do ClickUp, que é **por token, 100/min** — era a questão 1 e virou a §8 inteira.

1. **O plano do workspace sobe esse teto?** Planos superiores do ClickUp têm limite maior por token.
   Vale conferir **antes** de investir em §8.10, porque mudaria o orçamento por um fator grande e
   tornaria metade das ideias de §8 desnecessárias. O desenho não quebra se o teto subir: o balde lê
   o número de uma env e os cabeçalhos corrigem o resto.
2. **Quem é o consumidor externo, e ele precisa de e-mail?** A exposição de §11.5 é pequena, mas as
   duas travas de §11.6 (view curada e e-mail como escopo explícito) precisam da resposta antes da
   primeira chave. E vale perguntar junto se o que se quer de verdade não é a junção de §11.3 — que
   é trabalho no dashboard Python, não aqui.
3. **Quais spaces entram na allowlist de produção, e quem autoriza a mudança?** O padrão proposto é
   só o space de testes `90177957205`, e mudá-la é de `super`.
4. **Todo mundo que vai usar tem token com escrita nos spaces dos selos?** Se não, há dois casos a
   decidir: a pessoa sem token (recusa com frase, é a proposta) e a pessoa com token sem permissão
   no destino (401 do ClickUp, que a mensagem precisa traduzir em vez de repassar).
5. **O projeto do Google Cloud que vai abrigar o client pertence à organização?** É o que destrava
   `User Type: Internal` (§2.4), e com ele a trava de domínio passa a valer nos dois lados. Se o
   projeto for externo à org, o `Internal` não está disponível e a conferência de `hd` + domínio do
   e-mail passa a ser a **única** linha — continua correta, só fica sem a redundância.
6. **Os selos são os 5 do `equipes.csv` ou os 14 de `core.business_units`?** O v1 decidiu tabela
   própria, com a divergência **aceita e documentada**, e isso se mantém — e em repo próprio não há
   nem como haver FK. As duas armadilhas de nome continuam valendo porque quem cadastra é humano
   lendo nome: "Logos Editora" é **entidade fiscal, nunca selo**, e o selo de slug `logoseditora`
   chama-se **Clube de Filosofia**.
7. **Quem são os `admin` e os dois `super` da carga inicial?** No `parking` são
   `anna.cavaletti@` e `lucas.ferreira@`.
8. **Onde roda, e o deploy sai deste repo ou do agent da VPS?** A proposta é `clickup.barca.cc` com
   workflow próprio no push (§9.5). Precisa de uma decisão de quem administra o Caddy e o DNS.
9. **O corte da escrita do Python (D1 do v1) continua pendente, e continua sendo trabalho no outro
   repo.** Enquanto `/v1/templates|equipes|regras` aceitarem `POST`/`PUT`/`PATCH`/`DELETE`, template
   editado lá não aparece aqui — e o modo de falha é o pior: silencioso, descoberto quando uma lista
   nasce com a receita velha.

---

## 15. Fora de escopo da v1

Com o motivo, para que nada disto seja redescoberto como esquecimento:

- **`kind: container` (folder e space)** — o desenho do v1 §6.3 está pronto e correto (um mecanismo,
  `level: folder|space`, `children`/`use:`, validação de ciclo e profundidade, `POST /space/{id}/folder`
  com `parent_folder_id` e `POST /team/{id}/space` com `features` obrigatório). Sai por ordem, não
  por mérito: o `novo_escopo.md` pede template, selo, autenticação e auditoria.
- **Rotinas agendadas** — idem, v1 §7: `occurrence_key = <rotina>:<selo>:<competência>` com `UNIQUE`,
  fuso declarado na rotina (nunca herdado do host), falha parcial que **não** libera a chave. Exige
  um processo que vive sem ninguém conectado, e nada no `novo_escopo.md` pede isso.
- **OAuth 2.1 na porta do MCP** — §2.3. Entra quando um cliente exigir.
- **Dashboard, sincronização, cache e snapshots** — ficam no Python (~1500 linhas com números
  conferidos contra o ClickUp real: 11,4 mil tarefas, 27 spaces, cache em 110–130 ms). A API Python
  deixa de ser "a API do `cucli`" e passa a ser **o serviço de dashboard**. E isto não é só divisão
  de trabalho: um sync aqui exigiria token de serviço e 165–183 s de requisições contra o teto de
  §8 — §11.2. A composição certa está em §11.3.
- **Webhooks do ClickUp, Drive e Slack** — é o que o `clickup_integration` faz; outro produto.
- **Apagar lista, folder, space ou tarefa no ClickUp** — não é ferramenta em nenhuma versão.
- **Rollback automático de criação parcial** — o resultado lista tudo que foi criado, com id, e a
  `execucoes`/`execucao_itens` guarda. A limpeza é humana, de propósito.
- **Ferramenta MCP que recebe ou devolve o token** — §2.2. Não é "depois": é não.
- **Segundo fator próprio, e recuperação de senha por e-mail** — não há serviço de e-mail aqui, e
  construir um para isso seria construir o caminho de tomada de conta junto. Esqueceu a senha? Um
  `admin` reemite provisória com troca obrigatória. O segundo fator de verdade vem com o provider
  `google` (fase 3b), que é onde ele já existe.
- **Auto-cadastro no provider `local`** — §2.4. Com `google`, qualquer `@barca.cc` entra; com senha,
  não.
- **Dois providers ativos ao mesmo tempo** — §2.4: um caminho de senha mantido "para emergência" é
  como ele nunca morre.
- **Editar opção de campo personalizado existente** — a API do ClickUp não permite; falha com
  mensagem pedindo para ajustar no ClickUp e rodar de novo.
- **Status por nome em qualquer lugar** — classificação é sempre por **tipo**
  (`open`/`custom`/`done`/`closed`), para suportar lista com status próprios.

---

## Fontes verificadas

- **Molde do SSO, do banco e da trilha**: `apps/parking/api/src/{db.ts,lib/trilha.ts,lib/googleSso.ts,lib/jwt.ts,lib/cookies.ts,middleware/auth.ts}`, `api/schema/schema.sql`, `apps/parking/CLAUDE.md` (lidos em 23/10/2026).
- **Convenções, versões, fronteiras e a regra de autoria (#4447)**: `CLAUDE.md` da raiz do `barca-db`.
- **O que precisa ser copiado para um repo próprio**: `packages/barca-backend-shared/src/{autoria,logger,loadEnv,metrics,gracefulShutdown}.ts` — 536 linhas, das quais a metade Postgres de `autoria.ts` não se aplica (§5.1); e os imports reais do `parking` (`app.ts`, `db.ts`, `logger.ts`, `loadEnv.ts`, `index.ts`), que são o que define essa lista.
- **As restrições a copiar e como são impostas lá**: `.github/workflows/fast-gates.yml` (~20 guardas), `scripts/dev/check-{import-boundaries,migration-numbering,tabela-tem-autor,deprecated-deps}.mjs`, e a skill `.claude/skills/verify-dependency`.
- **Templates e `equipes.csv`**: `clickup-cli/templates/*` — 5 templates, 7 linhas × 5 selos, âncoras YAML em dois arquivos.
- **Algoritmo de responsáveis**: `clickup-cli/cucli/core/assignments.py` (`normalize`, `_name_pattern`, `resolve_users`).
- **O teto de 100 req/min por token**: informado pelo usuário em 23/10/2026. As contagens de §8.1 são derivadas dos próprios templates (tarefas × subtarefas, mais lista, status e campos), não medidas contra a API — medi-las na primeira execução real é o que confirma a estimativa.
- **Endpoints do ClickUp v2**: tabela de `clickup-cli/CLAUDE.md`, incluindo os dois não documentados (`override_statuses` no `PUT /list/{id}` e `POST /list/{id}/field`), verificados em 19/10/2026 no space de testes.
- **Versões de pacote**: `apps/parking/{api,frontend}/package.json` e `package.json` da raiz (`node >=22.22.0`, `pnpm 11.7.0`).
- **MCP SDK**: `apps/slack-bot/package.json` (`@modelcontextprotocol/sdk ^1.29.0`). Os nomes dos helpers de OAuth do SDK precisam ser conferidos na versão instalada (§2.3).
