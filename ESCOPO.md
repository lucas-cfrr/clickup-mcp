# Escopo: `clickup-mcp`

22/10/2026 · escopo para revisão, nada implementado ainda · **três decisões tomadas** (§1.1)

MCP server em TypeScript que cria estrutura no ClickUp a partir de templates versionados, com templates
por **selo**, **lista**, **folder** e **space**, mais cadastro de **novos templates**, **novos selos** e
**rotinas** agendadas.

Fontes lidas: `/home/lucas/clickup-cli` (projeto `cucli`, Python, 357 testes, API FastAPI em
`pivot/api` com as fases 1–3 concluídas), `/home/lucas/barca-db` (monorepo TypeScript, convenções e
versões de pacote) e `/home/lucas/clickup_integration` (serviço Fastify anterior, webhooks ClickUp +
Drive + Slack).

---

## 1. Resumo das decisões

### 1.1 Decidido em 22/10/2026

| # | Pergunta | Decisão |
|---|---|---|
| **D1** | Portar para TS e aposentar a escrita do Python, ou MCP como casca sobre a API Python? | **Aposentar o Python.** O núcleo de escrita vira TypeScript e é a única implementação. A fase 5 do pivô Python (`POST /templates/{slug}/aplicar`, `POST /regras/{id}/executar`) é **cancelada**, e o CRUD de templates/equipes/regras da API Python vira **somente leitura** no corte. Consequências em §4.4 e na nova **fase 2b** (§12). |
| **D2** | "pasta/folder" e "space" são níveis distintos? | **Folder e space são o mesmo mecanismo.** Um só `kind: container`, parametrizado por `level: folder \| space`. Nada de dois formatos de YAML. §6.3. |
| **D3** | Registro de selo próprio, ou casado com `core.business_units` do `barca-db`? | **Tabela própria.** O `slug` daqui é independente, e a divergência com os 14 selos do grupo é **aceita e documentada**, não reconciliada. §5.1. |

> **Leitura que assumi em D2, e que vale conferir:** "folder = space" entendido como *os dois níveis têm
> o mesmo desenho de template, então é um mecanismo só* — e não como *descarte o nível folder*. O escopo
> original pedia "pasta, folder e space", então manter os dois níveis atendidos pelo mesmo código é o
> que cobre as duas leituras. Se a intenção era **só space** (o selo nasce como space, folder não é
> usado), é um estreitamento de uma linha: tirar `folder` dos valores aceitos em `level`. Nada mais no
> escopo muda.

### 1.2 Demais decisões propostas (ainda para revisão)

| # | Decisão | Proposta |
|---|---|---|
| 1 | API HTTP também, ou só MCP? | **Só MCP** como porta de entrada. Ver §4 — a necessidade real não é uma API REST, é um **processo que roda sem humano** para as rotinas; isso é um worker, não uma API. |
| 2 | O que é reaproveitado do `cucli`? | O **núcleo de escrita** (~400 linhas de lógica pura: `build_plan`, `placeholders`, `assignments`, `rules`) é portado 1:1. O **núcleo de leitura** (sync, cache, dashboard, snapshots) **fica em Python**. Ver §3. |
| 3 | Como se garante a paridade do porte? | O `cucli` vira **oráculo**: golden files gerados pelo `--dry-run` do Python; o teste do TS exige plano idêntico para os 5 templates reais. Ver §11. |
| 4 | Onde mora o código? | **Repo próprio** (`/home/lucas/clickup_mcp`), espelhando as convenções do `barca-db` sem entrar nele. Ver §8. |
| 5 | Como um agente não estraga o workspace? | `dry_run` padrão `true`, `plan_hash` obrigatório para escrever, e **allowlist de destino de escrita** em variável de ambiente. Ver §10. |

---

## 2. O que existe hoje no `cucli`

Dois produtos dentro de um repositório, e a divisão importa para o escopo:

| Metade | Módulos | Tamanho | Papel |
|---|---|---|---|
| **Escrita** | `core/templates.py`, `core/assignments.py`, `core/placeholders.py`, `core/rules/`, `core/errors.py` | ~700 linhas, das quais ~400 de lógica pura | Template YAML → plano → listas/tarefas/campos/status no ClickUp; regras de automação por varredura |
| **Leitura** | `core/dashboard.py` + `painel.html`, `api/sincronizacao.py`, `api/snapshots.py`, `api/agendador.py`, `db/modelos.py` (`tarefas_cache`, `sincronizacoes`, `snapshots`) | ~1500 linhas + migrações | Lê 11,4 mil tarefas do workspace, mantém cache, grava snapshot diário, serve o painel |
| **Infra comum** | `core/client.py`, `api/auth.py`, `api/limite.py`, `api/crud.py`, `api/cota.py`, `api/auditoria.py` | ~600 linhas | Cliente HTTP com retry/429, chaves, token bucket, ETag/If-Match, auditoria |

O que o MCP pede é a **metade de escrita**. A metade de leitura custou uma fase inteira do pivô
(sincronização completa de 165–183 s, cache em memória, agendador próprio) e já funciona com números
conferidos contra o ClickUp real. Reescrevê-la em TypeScript seria trocar código provado por código
novo sem ganho nenhum para o agente.

---

## 3. O que pode ser aproveitado (dissertação)

### 3.1 Porta 1:1 — lógica pura, sem rede, já coberta por teste

Esta é a parte valiosa, e ela é pequena. São ~400 linhas que carregam decisões que só aparecem depois
de errar em produção:

| Origem | O que leva junto |
|---|---|
| `core/placeholders.py` (40 linhas) | `{{var}}` em string, lista e dict aninhado; `names()` para descobrir as variáveis que um template exige. Variável usada e não informada é erro, não string vazia. |
| `core/assignments.py` (119 linhas) | `normalize()` (NFKD + remove combinantes + casefold) — é o que faz `Edicao` casar com `Edição`. `_name_pattern()`: cada palavra como início de palavra, em ordem, com qualquer coisa entre elas, de forma que `Gabriela Leal` case com `Gabriela de Moraes Leal` e `Ana` **não** case com `Mariana`. `resolve_users()` falha com a lista completa de problemas **antes** de escrever qualquer coisa. |
| `core/templates.py` (210 linhas) | `build_plan` e tudo que ele resolve: `_to_ms` manda a data **ao meio-dia local** (sem isso o fuso desloca o dia no ClickUp); `_add_months` limita ao fim do mês (31/10 − 1 mês = 30/09); `_repetitions` para `days_of_month` e `weekday_of_month` com `{{dia}}`/`{{n}}` e rebase da data das subtarefas; `_statuses_spec` exige primeiro `open` e ao menos um `closed`; `_ensure_fields` reaproveita campo herdado de space/folder/workspace por nome normalizado. |
| `core/rules/` | O desenho do registry (`@condition`/`@action`, cláusula = dict de um único par, nome duplicado é erro), as 12 condições, as 7 ações, e o cache de tarefas por `(lista, include_closed)` compartilhado entre regras — é o que faz a ação de uma regra valer para a regra seguinte. |
| `core/errors.py` | `CucliError` como fronteira entre erro esperado (mensagem em pt-BR, sem traceback) e bug. |

Dois pontos de tradução que merecem atenção no porte:

- `normalize()` em TS: `s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim()`. O
  `casefold()` do Python e o `toLowerCase()` do JS divergem em casos como `ß`; irrelevante para nomes
  de pessoa e função em pt-BR, mas o teste de paridade (§11) cobre.
- `ThreadPoolExecutor` nível a nível vira `Promise.all` por nível, com um semáforo de `workers`. A
  dependência real é a mesma: a subtarefa só existe depois do `id` do pai.

### 3.2 Reaproveita o **comportamento**, reescreve o código

| Origem | O que precisa ser preservado |
|---|---|
| `core/client.py` (150 linhas) | Timeout 30 s; até 3 retries; rede/5xx com backoff `2**n`; **429 espera até `X-RateLimit-Reset`**, clampado entre 1 e 60 s; paginação por `page` até `last_page` ou página vazia; booleano de query vira `"true"`/`"false"`; auth é `Authorization: <pk_...>` **sem `Bearer`**. Em TS: `fetch` + `undici`, mesma semântica. |
| `api/cota.py` | Balde global de 80 req/min para toda chamada do serviço ao ClickUp, abaixo das ~100 do token. Sem ficha, a chamada **espera** em vez de falhar. Com rotina + agente no mesmo token, isso não é opcional. |

### 3.3 Reaproveita como **conhecimento**, não como código

Vale mais que o código em alguns casos:

- **A tabela de endpoints do `CLAUDE.md`** do `cucli`: 16 endpoints da v2 com quem chama cada um. Inclui
  os **dois não documentados**, verificados em 19/10/2026 no space de testes: `override_statuses` +
  `statuses` no `PUT /list/{id}`, e `POST /list/{id}/field`. Isso é mês de tentativa e erro.
- **A armadilha de campo personalizado**: `_ensure_fields` envia as opções como `label`, que a API aceita
  em `labels`, mas `drop_down` exige `name` (erro `FIELD_023`). Hoje só `url` e `labels` são usados; ao
  suportar `drop_down`, converter `label` → `name`.
- **O contrato de CRUD do pivô** (`docs/plano-api.md`, decisões das fases 1–3): `versao` inteira com
  `ETag: "<versao>"`; `If-Match` obrigatório em `PUT`/`PATCH`/`DELETE` (sem ele **428**, versão
  divergente **412**); exclusão lógica com `deleted_at` e reativação da mesma linha pelo mesmo
  identificador; auditoria com diff `{campo: [antes, depois]}`; paginação `?limit=&cursor=` opaco.
  É um desenho já pressionado — o MCP herda as regras, não os endpoints.
- **Template guardado como texto YAML, não como objeto**: foi decisão explícita da fase 2, para não
  perder comentários e âncoras do usuário. Os 5 templates reais usam âncoras (`&lp` / `*lp` em
  `box-do-mes.yaml`).
- **O conjunto de fixtures**: os 5 templates (`sprint`, `box-do-mes`, `conteudo-do-mes`,
  `posts-instagram`, `videos-youtube`), o `equipes.csv` com 7 funções × 5 selos, e o `rules.yaml`. Foram
  o critério de pronto da fase 2 do pivô e são o critério de pronto da fase 1 daqui.
- **A regra de segurança operacional**: escrita real só no space de testes `90177957205` ("Teste Lucas"),
  e apagar o que criar. No `cucli` isso é um parágrafo de `CLAUDE.md` que um humano lê. Num MCP
  precisa ser **código** (§10).

### 3.4 Não reaproveita

| Descartado | Por quê |
|---|---|
| `cli.py` + `commands/` (argparse) | O MCP é a interface. A CLI do `cucli` continua existindo para quem já a usa. |
| `api/` (FastAPI, rotas, chaves, token bucket por chave) | Substituído pelo MCP; sem rota HTTP pública não há chave nem rate limit por cliente a administrar. O `limite.py` só volta se a fase 5 (§12) acontecer. |
| `db/modelos.py` + Alembic | Reexpresso no stack TS. As tabelas de leitura (`tarefas_cache`, `sincronizacoes`, `snapshots`) ficam no banco do Python. |
| `core/dashboard.py`, `painel.html`, plano do Dash | Metade de leitura. Fica em Python (§2). |
| `plugins.py` + `plugins/` | O ponto de extensão passa a ser a ferramenta MCP. Carregar `.py` em runtime não tem análogo que valha a pena aqui. |
| `clickup_integration` (Fastify, webhooks) | Serviço anterior, desenho diferente (webhook ClickUp + Drive + Slack, regra de atribuição por regex em banco). **Dois pedaços aproveitáveis**: o `src/clients/clickup.ts` como ponto de partida do cliente em TS, e a lição de que webhook do ClickUp exige URL pública + segredo — relevante se algum dia as rotinas virarem reativas em vez de agendadas. |

### 3.5 O que falta no `cucli` e o escopo precisa criar

| Falta | Detalhe |
|---|---|
| Criar **folder** | `POST /space/{space_id}/folder`, corpo `{name, parent_folder_id?}`. Não existe no `ClickUpClient` hoje. |
| Criar **space** | `POST /team/{team_id}/space`, corpo `{name, multiple_assignees, features{...}}` — `multiple_assignees` e `features` são **obrigatórios**, o que significa que um template de space precisa declarar as features. |
| Templates de nível folder e space | Não existem. §6. |
| Selo como registro de primeira classe | Existe na API Python (`equipes`, tabela `equipes` com `funcoes` + `user_ids`); o `cucli` CLI só conhece coluna de CSV. Porta o desenho da API. |
| Agendamento de criação | O agendador do `cucli` é uma thread com duas tarefas fixas (sincronizar, snapshot). Rotina que **cria** coisa precisa de cron e, principalmente, de idempotência por ocorrência (§7). |
| Templates nativos do ClickUp | `POST /space/{id}/folder_template/{template_id}` e `POST /{folder\|space}/{id}/list_template/{template_id}` existem. Não são usados hoje. Proposta: §6.4. |

---

## 4. Só MCP, ou API também?

### 4.1 O que cada candidato resolve

| Precisa | MCP (stdio) resolve? | API HTTP resolve? | Worker resolve? |
|---|---|---|---|
| Agente cria lista/folder/space a partir de template | **sim** | sim, com um cliente por cima | não |
| Agente cadastra template/selo/rotina | **sim** | sim, com um cliente por cima | não |
| Validar antes de escrever, auditar, versionar | **sim** (está no núcleo, não na porta) | sim | sim |
| **Rotina rodar no dia 25 às 9h sem ninguém aberto** | **não** | não por si só | **sim** |
| Segundo consumidor não-agente (UI web) | não | sim | não |

A conclusão que importa: **API HTTP não resolve nada que o MCP não resolva, e não resolve o único
requisito que o MCP não atende.** Um servidor MCP por stdio vive enquanto o cliente está acoplado;
rotina agendada exige processo próprio. Isso é um **worker com cron**, não uma API REST — API é o que
se constrói quando há um consumidor remoto heterogêneo, e aqui não há.

### 4.2 Recomendação: três artefatos, um núcleo

```
packages/clickup-core/     núcleo: plano, selos, regras, cliente ClickUp, persistência
                           (sem I/O de MCP, sem console.log — espelha "núcleo sem I/O de CLI" do cucli)
apps/clickup-mcp/          servidor MCP (stdio). Camada fina de ferramentas sobre o núcleo.
apps/clickup-routines/     worker de rotinas: cron + idempotência + histórico.
```

O que isso compra: a regra que o `cucli` tem teste para garantir (`tests/test_core.py` falha se
`cucli/core` usar `print`, `argparse` ou `sys.exit`) continua valendo, e trocar a porta não toca o
núcleo. O MCP e o worker chamam exatamente a mesma função `applyTemplate`.

### 4.3 Quando uma API passa a valer

Dois gatilhos, nenhum presente hoje:

1. **Consumidor não-agente e não-worker** — por exemplo uma tela para o time comercial escolher selo e
   mês. Aí a resposta ainda **não** é um REST paralelo: é servir o mesmo servidor MCP por **Streamable
   HTTP** (o `@modelcontextprotocol/sdk` suporta) com autenticação, ou um BFF fino. Dois contratos para
   o mesmo domínio é o que o pivô do Python está pagando agora.
2. **O MCP precisar rodar remoto** para mais de uma máquina, com chave por pessoa. Aí volta o
   `api/limite.py` (token bucket por chave) e o `api/auth.py` (chave `cuk_`, hash SHA-256, escopos
   `leitura` < `escrita` < `admin`) — ambos portáveis do Python praticamente como estão.

### 4.4 Aposentar a escrita do Python (D1) — o que isso implica

Decidido: o núcleo de escrita em TypeScript é a **única** implementação. O risco que a decisão evita é
duas implementações de `build_plan` divergindo em silêncio; o risco que ela **cria** é período de
convivência com duas fontes da verdade. Quatro consequências concretas, nenhuma automática:

**1. A API Python perde a escrita, e isso precisa ser um ato, não um acordo.** Hoje
`/v1/templates`, `/v1/equipes` e `/v1/regras` aceitam `POST`/`PUT`/`PATCH`/`DELETE`. Se continuarem
aceitando depois do corte, template editado lá não aparece aqui e vice-versa — e o modo de falha é o
pior possível: silencioso, descoberto quando uma lista nasce com a receita velha. No corte, essas rotas
passam a **405** com mensagem apontando o MCP. O `GET` fica, porque não custa nada e serve de conferência
durante a transição.

**2. A fase 5 do pivô Python é cancelada.** `POST /templates/{slug}/aplicar` e
`POST /regras/{id}/executar` não serão construídos. O que sobra do plano dela — "a CLI vira cliente da
API" — também cai: `cucli list create` e `rules run` **continuam locais e congelados** (param de receber
feature, seguem funcionando para quem já usa), ou são apagados quando o MCP cobrir o uso real. Não há
razão para transformá-los em cliente de nada.

**3. Existe migração de dados, e ela tem ponte pronta.** O banco Python tem templates, equipes e regras
já importados e versionados (fase 2, 292 testes). O caminho do corte **não** é SQL nem script novo: é o
`python -m cucli.api exportar <pasta>`, que já existe, já é idempotente e já foi verificado ponta a ponta
("os templates voltam com o mesmo texto, `read_team_csv` e `load_rules` leem o mesmo"). Exporta para
YAML/CSV → o MCP importa. Isso virou a **fase 2b** em §12, com critério de pronto próprio.

**4. O que o Python mantém, e por quê.** Dashboard, sincronização, `tarefas_cache`, `sincronizacoes`,
`snapshots` e o agendador deles. São ~1500 linhas com números **conferidos contra o ClickUp real**
(11,4 mil tarefas, 27 spaces, resposta de 110–130 ms do cache) e nada no pedido do MCP toca isso.
A API Python deixa de ser "a API do cucli" e passa a ser **o serviço de dashboard**.

> **Consequência operacional que vem de graça:** com a escrita fora do Python, o `api/limite.py` (token
> bucket por chave) e o `api/auth.py` (chaves `cuk_`) servem a um serviço que só lê cache. O que continua
> valendo nos dois lados é o **balde global de 80 req/min** do §3.2 — e agora com um consumidor novo
> (o worker de rotinas) disputando o mesmo token `pk_`. Ver questão 4 de §13.

---

## 5. Modelo de domínio

```
Selo        marca (RealPolitik, Logos, Timeless, Psicologia, Teste) + equipe por função
              + destinos padrão (space/folder onde as coisas daquele selo nascem)
Template    receita versionada, de um de três níveis: list | folder | space
Rotina      (template | conjunto de regras) + cron + escopo (selos) + idempotência por ocorrência
Plano       resultado puro de resolver um template com variáveis, sem rede. É o que o agente revisa.
Execução    aplicação de um plano. Tem autor, horário, o que criou e o plan_hash revisado.
```

### 5.1 Selo

Hoje um selo é só o **nome de uma coluna** do `equipes.csv`. Promovido a registro:

```ts
export interface Selo {
  slug: string;                            // 'logos' — minúsculo, estável
  name: string;                            // 'Logos' — o que aparece em {{selo}}
  roles: Record<string, string[]>;         // 'Copy' -> ['Kevin'], na ordem de entrada
  userIds: Record<string, number>;         // 'Kevin' -> 123, resolvido no momento de salvar
  defaults?: { spaceId?: string; folderId?: string };
  deletedAt?: Date | null;
  version: number;
}
```

Três decisões herdadas da fase 2 do pivô, que valem aqui: função sem ninguém fica com **lista vazia**
(não some, para não virar "sem responsável" por acidente); `userIds` é resolvido **ao salvar**, tirando
`resolve_users` do caminho de criação de lista; e selo é achado sem diferenciar acento e maiúscula, então
`Logos` e `logos` não coexistem.

**D3: tabela própria.** O `slug` daqui é independente do registro canônico do grupo — não há FK, não há
sincronização, não há coluna de mapeamento. O que a decisão compra: o MCP sobe sem depender do cluster
Postgres do `barca-db`, sem migração pelo workflow `Apply Migration` e sem a regra de autoria
(`comAutor`, `audit.anexa`). O que ela custa está escrito abaixo, de propósito.

> **A divergência aceita, para quem ler isto em seis meses.** O `barca-db` tem **14 selos** em
> `core.business_units`; aqui começam **5** (as colunas do `equipes.csv`). Os dois conjuntos **vão
> divergir** — selo novo cadastrado lá não aparece aqui. Isso é consequência escolhida de D3, não
> esquecimento: o único uso do selo neste produto é "de quem é a equipe e onde a estrutura nasce", que
> não depende do cadastro fiscal do grupo.
>
> Duas armadilhas de nome, que valem **independentemente** da tabela ser própria, porque quem cadastra é
> humano lendo nome: "Logos Editora" é **entidade fiscal, nunca selo** (ela emite por 11 dos 14 selos, o
> que torna o nome ambíguo 11:1), e o selo de slug `logoseditora` chama-se **Clube de Filosofia**. Quem
> cadastrar um selo chamado "Logos Editora" aqui criou um registro que não corresponde a selo nenhum.
>
> Se um dia a reconciliação for necessária, o caminho é uma coluna `barca_slug` nova — **não** antecipada
> agora, pela regra do `barca-db` de preferir solução direta a abstração especulativa.

### 5.2 Rotina

```ts
export interface Routine {
  slug: string;
  cron: string;                  // '0 9 25 * *'
  timezone: string;              // 'America/Sao_Paulo' — obrigatório, não herdado do host
  action:
    | { kind: 'applyTemplate'; template: string; forEachSelo: string[] | '*';
        target: TargetRef; vars: Record<string, string>; start: StartRef }
    | { kind: 'runRules'; rules: string[] | '*'; dryRun: boolean };
  enabled: boolean;
  version: number;
}
```

---

## 6. Templates: `kind` e composição

### 6.1 Compatibilidade com o que existe

Arquivo com `list:` no topo e sem `kind:` **é** `kind: list`. Os 5 templates atuais continuam valendo
sem edição — e é exatamente isso que o teste de paridade da fase 1 verifica.

### 6.2 `kind: list` — o que já existe hoje

Formato inalterado: `list`, `tasks` (com `due_in_days`, `due_in_months`, `start_in_days`, `checklists`,
`subtasks`, `repeat: days_of_month | weekday_of_month` + `weekday`), `assign_by_team`, `custom_fields`,
`statuses`. Duas adições:

```yaml
kind: list                 # opcional quando há 'list:'
selos: [RealPolitik, Logos, Timeless, Psicologia]   # ou '*'; quem pode aplicar
vars:                                               # declaração explícita (hoje é implícita)
  selo:   {type: selo,  required: true}
  start:  {type: date,  default: today}
  numero: {type: string, required: true}
```

`vars` resolve um incômodo real: hoje as variáveis são descobertas varrendo `{{...}}` no YAML
(`template_variables`), o que funciona mas não diz o **tipo** nem o **default**. Com `type: selo`, a
ferramenta MCP pode oferecer a lista de selos válidos ao agente em vez de deixá-lo adivinhar. A
descoberta implícita continua como fallback para template sem bloco `vars`.

### 6.3 `kind: container` — folder e space pelo mesmo mecanismo (D2)

São **dois tipos de template**, não quatro: `list` e `container`. O que muda entre folder e space é uma
palavra (`level`) e um bloco que só o space exige (`features`):

```yaml
kind: container
level: folder                       # folder | space
name: "{{selo}} — {{mes_nome}}/{{aa}}"
selos: '*'
vars:
  selo:  {type: selo, required: true}
  start: {type: date, default: today}
children:                           # mesma chave nos dois níveis
  - use: posts-instagram            # reaproveita template por slug (de lista OU de container)
    vars: {selo: '{{selo}}'}        # variáveis repassadas; o resto herda
  - use: videos-youtube
  - use: conteudo-do-mes
  - inline:                         # ou define na hora, mesmo formato de kind: list
      list: {name: 'Avulsos'}
      tasks: []
```

```yaml
kind: container
level: space
name: "{{selo}}"
features:                           # obrigatório quando level: space (o POST /team/{id}/space exige)
  multiple_assignees: true
  due_dates: {enabled: true, start_date: true, remap_due_dates: true, remap_closed_due_date: false}
  tags: {enabled: true}
  custom_fields: {enabled: true}
  checklists: {enabled: true}
  time_tracking: {enabled: false}
  time_estimates: {enabled: true}
  remap_dependencies: {enabled: true}
  dependency_warning: {enabled: true}
  portfolios: {enabled: true}
children:
  - use: conteudo-mensal            # um container de level: folder
  - use: comercial
  - use: sprint                     # um kind: list vira lista sem folder, direto no space
    vars: {numero: '1'}
```

A chave `children` é a mesma nos dois níveis, e o que cada filho vira sai do `kind` **do template
referenciado**, não de uma chave do pai (era isso que `lists:` vs `folders:` duplicava). Daí as regras de
aninhamento, que são três e o validador verifica antes de qualquer escrita:

| Pai | Filho `kind: list` | Filho `kind: container` / `level: folder` | Filho `level: space` |
|---|---|---|---|
| `level: space` | lista sem folder no space | folder no space | **erro**: space não aninha space |
| `level: folder` | lista no folder | subfolder (`parent_folder_id`) | **erro** |

O terceiro caso é o que justifica validar: subfolder é suportado pela API
(`POST /space/{space_id}/folder` aceita `parent_folder_id`, e o parent precisa ser do **mesmo space** do
path), então `folder` dentro de `folder` é legítimo. Space dentro de qualquer coisa não é.

Por que composição e não um DSL por nível: o `build_plan` de hoje já produz o plano de uma lista. Um
container é `n` chamadas de `build_plan` mais um `POST` do próprio nível. Nenhuma lógica nova de data,
variável ou responsável — e o `--dry-run` continua sendo um plano único, revisável de uma vez.

Duas verificações que o unificado ganha de graça, e que o desenho de dois `kind` não tinha: **ciclo** no
grafo de `use:` (um container que se referencia, direta ou indiretamente) e **profundidade máxima**, para
que um template não gere mil listas por engano. As duas rodam no plano, sem rede.

O plano fica uma árvore, e o `apply` a percorre **de cima para baixo** (space → folders → lists →
tarefas nível a nível), porque cada nível precisa do `id` do pai. Validação **inteira antes da primeira
escrita**, como hoje: todo selo existe, todo `use:` resolve, toda variável está informada, todo
responsável foi resolvido em `user_id`.

> **Limitação herdada, que precisa estar no plano:** se a criação falha no meio, o ClickUp fica com
> estrutura pela metade — a API não tem transação. O `cucli` documenta isso para campos personalizados
> ("se der erro aqui, apague a lista criada pela metade"). Para folder e space o estrago é maior.
> Proposta: o resultado do `apply` lista **tudo que foi criado, com id**, mesmo em caso de erro, para que
> a limpeza seja possível; e a `Execucao` grava essa lista. Rollback automático fica **fora** do escopo
> v1 (apagar coisa no ClickUp por conta própria é pior que deixar o lixo visível).

### 6.4 Templates nativos do ClickUp: usar ou não

O ClickUp tem endpoints de template: `POST /space/{space_id}/folder_template/{template_id}`,
`POST /folder/{folder_id}/list_template/{template_id}`, `POST /space/{space_id}/list_template/{template_id}`,
mais os `Get Folder Templates` / `Get List Templates` para descobrir ids (prefixo `t-`). Não há
equivalente para criar **space** a partir de template.

Proposta: **o YAML continua sendo a fonte da verdade**, porque é o que dá variável, versão, diff,
revisão e `--dry-run`. Template nativo entra em dois papéis secundários:

- **importação**: `importar_template_nativo` lê um template do workspace e gera o YAML correspondente,
  como ponto de partida para quem já montou a estrutura na interface;
- **atalho declarado**: um `kind: list` pode trazer `from_native: t-15363293` em vez de `tasks`, para o
  caso em que a estrutura já existe como template nativo e não vale transcrever. Nesse caso o plano não
  pode detalhar as tarefas (o endpoint é uma caixa-preta), e a ferramenta precisa dizer isso ao agente
  em vez de fingir um plano completo.

---

## 7. Rotinas: o requisito difícil é idempotência

As regras do `cucli` são "idempotentes por convenção": o motor não guarda estado, e quem escreve a
regra usa `missing_tag` + `add_tag` para ela não repetir. **Isso não serve para rotina que cria coisa** —
não existe tag para pôr num folder que ainda não existe, e rodar duas vezes cria duas estruturas.

Proposta: chave de ocorrência explícita.

```
occurrence_key = <rotina>:<selo>:<competência resolvida>
ex.:             posts-do-mes:logos:2026-11
```

Tabela `routine_runs` com `UNIQUE (routine_slug, occurrence_key)`. O worker:

1. resolve as variáveis da ocorrência (inclusive `start`, de `next_month` para `2026-11-01`);
2. monta a `occurrence_key` e tenta **inserir** a linha como `pendente` — conflito de chave única é
   `no-op`, não erro;
3. monta o plano, aplica, grava `concluida` com os ids criados;
4. em erro, grava `falhou` com a mensagem **e a lista do que já foi criado**, e **não** libera a chave —
   repetir exige ação humana (`executar_rotina` com `force_occurrence`), porque repetir sozinha depois de
   uma falha parcial é como se duplica estrutura.

Duas coisas que o escopo herda do `cucli` e mantém: `timezone` é **declarado na rotina**, nunca herdado
do host (o `cucli` usa fuso local do servidor e isso já é uma dívida anotada no plano dele); e o balde
global de 80 req/min é compartilhado entre worker e MCP, porque é o mesmo token `pk_`.

---

## 8. Onde mora e com que stack

### 8.1 Repo próprio, convenções do `barca-db`

Recomendo **repo próprio** em `/home/lucas/clickup_mcp`, não dentro do `barca-db`. O motivo é custo de
porta de entrada, medido no próprio monorepo: tudo que entra lá passa pelos dois checks obrigatórios do
ruleset `master-protection` e carrega, entre outras coisas, inventário do mapa de superfície
(`pnpm repo:surface`), piso de contexto por app, fronteiras de import e o gate de `audit.anexa` para
tabela nova. São gates bons para os 17 apps de domínio do grupo, e sobra para um servidor MCP de uma
integração.

**O gatilho para entrar no `barca-db`** é concreto: o worker de rotinas precisar do cluster Postgres do
grupo. Aí vale, e aí a regra de autoria passa a valer — "toda escrita na plataforma tem autor", com
`comAutor({ ator: 'worker:clickup-routines' }, ...)` de `@barca/backend-shared/autoria`, e
`SELECT audit.anexa(...)` na migração de cada tabela nova, senão o `fast-gates` reprova. Nesse cenário o
layout seria `packages/clickup-core` + `apps/clickup-mcp` + os triggers da rotina no `apps/cron-worker`
que já existe, respeitando `apps/* não importa apps/*`.

### 8.2 Stack (versões conferidas no `barca-db`, não chutadas)

| Item | Versão/escolha | De onde |
|---|---|---|
| Node | `>=22.22.0` | `engines` do `barca-db` |
| Gerenciador | pnpm `11.7.0` + workspace | `packageManager` do `barca-db` |
| TypeScript | `^7.0.2` | 32 dos 33 `package.json` do `barca-db` |
| Lint | `oxlint`, config única na raiz | `.oxlintrc.json`; o `barca-db` saiu do ESLint de propósito |
| Formato | `biome` | `biome.json` |
| Teste | `vitest ^4.1.11` | `barca-db` |
| Validação | `zod ~4.3.6` | `slack-bot`; o `clickup_integration` está em zod 3 — **ir para 4** |
| Log | `pino ^10.3.1` | `slack-bot`. **No MCP stdio, log vai para stderr**, nunca stdout (stdout é o transporte). |
| MCP | `@modelcontextprotocol/sdk ^1.29.0` | `slack-bot` |
| YAML | `yaml` (npm) | **não** `js-yaml`: o `yaml` tem Document API que **preserva comentário** na ida e volta. Isso resolve de forma mais limpa o que o `cucli` resolveu guardando o template como texto. |
| HTTP | `fetch` nativo + `undici` | sem `axios`; o `cucli` tem a regra de um único ponto de acesso HTTP e ela se mantém |
| Banco | **SQLite** (`node:sqlite`) atrás de uma interface, `pg 8.22.0` quando for Postgres | §8.1 |
| Cron | `cron` ou `croner` (precisa de timezone correto) | o `cucli` escreveu agendador próprio porque eram duas tarefas fixas; aqui são N rotinas com cron e fuso, então vale a dependência |

### 8.3 Idioma

Regra do `barca-db`: **prosa em pt-BR, identificador em inglês**. Com uma exceção que vem do precedente
do `slack-bot`: **nome de ferramenta MCP é prosa**, porque é o que o modelo lê para decidir — lá as
ferramentas se chamam `minhas_permissoes` e companhia. Então: `applyTemplate()` em TS,
`aplicar_template` como ferramenta MCP.

---

## 9. Superfície de ferramentas MCP

Nome em pt-BR (§8.3). Entrada e saída com schema `zod`. Toda ferramenta de escrita tem
`dry_run` com padrão `true`.

**Descoberta (leitura, sem efeito)**

| Ferramenta | O que faz |
|---|---|
| `arvore` | Hierarquia team → space → folder → list com ids. É o `cucli tree`. Com cache curto, porque o agente a chama muito. |
| `listar_templates` / `ler_template` | Templates ativos; o `ler` devolve YAML, `kind`, `vars` com tipo e os selos permitidos. |
| `listar_selos` / `ler_selo` | Selos, funções e `user_ids`. |
| `listar_rotinas` / `ler_rotina` / `historico_rotina` | Rotinas e as últimas execuções com `occurrence_key` e status. |
| `membros` | Membros do workspace (nome, email, id), para cadastrar selo. |

**Planejar e aplicar**

| Ferramenta | O que faz |
|---|---|
| `planejar_template` | Resolve template + variáveis + selo e devolve o **plano inteiro** (árvore, datas em ms e legíveis, responsáveis por nome) mais um `plan_hash`. Não toca a rede além de ler membros e campos. É o `--dry-run`. |
| `aplicar_template` | Cria. Exige `plan_hash` de um `planejar_template` anterior **e** `confirmar: true`. Devolve tudo que criou, com id, inclusive em caso de erro parcial. |
| `executar_regras` | Roda regras; `dry_run: true` por padrão. |
| `executar_rotina` | Dispara uma rotina fora do horário; `dry_run: true` por padrão; `force_occurrence` para repetir ocorrência já gravada. |

**Cadastro**

| Ferramenta | O que faz |
|---|---|
| `criar_template` / `atualizar_template` | Valida antes de salvar, com a mesma validação do `apply`: `build_plan` com `"exemplo"` em cada variável (menos as de repetição, `dia`/`n`, para que uso fora de `repeat` continue dando erro). Template inválido nunca é salvo. |
| `criar_selo` / `atualizar_selo` | Resolve nome → `user_id` contra os membros; nome ausente ou ambíguo é erro com a lista completa, nada é salvo. |
| `criar_rotina` / `atualizar_rotina` / `ativar_rotina` | Valida cron, fuso, template referenciado e selos. |

**Sem `excluir_*` na v1.** Exclusão lógica de template/selo/rotina entra com a regra de "selo em uso por
template ativo não pode ser excluído" (409) que a fase 2 do pivô já desenhou, mas depois. Apagar coisa
**no ClickUp** não é ferramenta em nenhuma versão deste escopo.

---

## 10. Guardrails

Um MCP que escreve num workspace de produção, operado por um modelo, precisa das regras em código.
Quatro, em ordem de importância:

1. **Allowlist de destino de escrita.** `CLICKUP_MCP_WRITE_SCOPE=space:90177957205,folder:...`.
   Toda escrita resolve o destino até o space e recusa fora da lista. **Sem a variável definida, o
   padrão é apenas o space de testes `90177957205`** — produção exige configuração explícita. Isso
   transforma a regra do `CLAUDE.md` do `cucli` ("escrita real só no space de testes") em verificação.
2. **`plan_hash` obrigatório.** `aplicar_template` só aceita um hash devolvido por
   `planejar_template` na mesma sessão, e revalida que o plano recalculado tem o mesmo hash. O modelo
   não consegue escrever sem antes produzir um plano revisável, e não consegue escrever um plano
   diferente do que foi mostrado.
3. **`dry_run: true` por padrão** em tudo que escreve, com `confirmar: true` separado. Dois campos de
   propósito: um diz "não é simulação", o outro diz "eu quis isso".
4. **Auditoria de toda escrita** — quem (cliente MCP identificado), quando, qual template, quais
   variáveis, `plan_hash`, e os ids criados. É a tabela `auditoria` do pivô, com o diff
   `{campo: [antes, depois]}` para os cadastros.

E duas de forma: erro esperado vira mensagem em pt-BR (o `CucliError`), não stack trace; e nenhuma
ferramenta devolve o token.

---

## 11. Testes

Herda o regime do `cucli`: **sem rede e sem token**, com `ClickUpClient` falso que grava as chamadas, e
relógio falso para rate limit e cron.

O teste que decide se o porte está certo:

**Paridade por golden file.** Um script roda o `cucli` Python com `--dry-run` sobre os 5 templates reais
× os 5 selos × um `--start` fixo, e grava os planos em `tests/golden/`. O teste do TS exige plano
**idêntico** — mesmas datas em ms, mesma ordem de tarefa, mesmos `assignee_names`, mesmos
`custom_fields` e `statuses`. Os 357 testes do Python deixam de ser código reaproveitado e passam a ser
**especificação executável**: qualquer divergência de `normalize`, de `_add_months` ou de rebase de data
em `repeat` aparece aqui, não em produção.

Além disso:

| Camada | O que cobre |
|---|---|
| Núcleo puro | `render`, `names`, `normalize`, `nameMatch`, `resolveUsers` (ausente/ambíguo), `buildPlan` por `kind`, composição de folder/space, validação de `statuses` e `vars` |
| Cliente | 429 espera até `X-RateLimit-Reset` (relógio falso), backoff em 5xx, paginação até `last_page`, booleano de query |
| Guardrails | escrita fora da allowlist recusada; `aplicar` sem `plan_hash` recusado; `plan_hash` de plano diferente recusado |
| Rotinas | cron com fuso declarado; ocorrência repetida é no-op; falha parcial não libera a chave; histórico grava os ids criados |
| Integração real | **manual, atrás de flag**, só no space `90177957205`, e o teste apaga o que criou. Inclui o contrato dos dois endpoints não documentados (`override_statuses`, `POST /list/{id}/field`) — o `cucli` já aponta "teste de contrato semanal" como mitigação de risco. |

---

## 12. Fases

No formato do `plano-api.md`: cada fase é uma branch com critério de pronto.

| Fase | Entrega | Pronto quando |
|---|---|---|
| **0 — Fundação** | Repo, pnpm/Nx/TS7/vitest/oxlint/biome, `ClickUpClient` em TS com paridade de retry/429/paginação, balde global, ferramenta `arvore`, servidor MCP vazio. | `arvore` lista o workspace real; o teste de 429 passa com relógio falso; o servidor acopla num cliente MCP. |
| **1 — Núcleo de lista** | `placeholders`, `assignments`, `buildPlan` completo (`repeat`, `due_in_months`, `statuses`, `custom_fields`, `checklists`, `subtasks`), golden files do Python. | Os 5 templates × 5 selos produzem plano **idêntico** ao `--dry-run` do `cucli`. |
| **2 — MCP e guardrails** | `planejar_template`, `aplicar_template`, `plan_hash`, allowlist, auditoria, persistência (SQLite atrás de interface), `criar_template`/`atualizar_template`. | Aplicar sem `plan_hash` é recusado; escrita fora da allowlist é recusada; **uma lista real criada no space de testes e apagada**. |
| **2b — Corte do Python** (nova, de D1) | Importar o acervo do banco Python via `cucli.api exportar`; `POST`/`PUT`/`PATCH`/`DELETE` de `/v1/templates\|equipes\|regras` passam a **405** apontando o MCP; cancelar a fase 5 do pivô no `plano-api.md`; congelar `cucli list create`/`rules run`. | Os 5 templates, os 5 selos e as regras do banco Python estão no MCP e **geram o mesmo plano** que geravam lá (reusa o golden file da fase 1); escrita na API Python responde 405; não existe mais caminho de escrita duplicado. |
| **3 — Selos e containers** | Selo como registro em **tabela própria** (D3) + `criar_selo`/`atualizar_selo`; `kind: container` com `level: folder\|space` (D2), validação de aninhamento, ciclo e profundidade; `POST /space/{id}/folder` (com `parent_folder_id`) e `POST /team/{id}/space` no cliente. | Um container `level: folder` cria folder + 3 listas + tarefas para um selo no space de testes, com um único plano revisado antes; `level: space` dentro de container é recusado no plano; ciclo de `use:` é recusado no plano. |
| **4 — Rotinas** | Worker com cron e fuso, `routine_runs` com `occurrence_key`, `criar_rotina`/`ativar_rotina`/`executar_rotina`, `historico_rotina`. | Rotina agendada para o minuto anterior roda **uma vez** com relógio falso; rodar a mesma ocorrência de novo é no-op; falha parcial registra os ids criados. |
| **5 — Opcional** | Importar template nativo do ClickUp; transporte HTTP + chave por cliente (portando `auth.py` e `limite.py`). | Só se os gatilhos de §4.3 aparecerem. |

Fases 0–2b entregam o que o pedido chama de "criar templates" com segurança e **sem fonte da verdade
duplicada**; 3 entrega "por selo, lista, folder e space"; 4 entrega "rotinas".

**A 2b não é opcional e não pode escorregar para depois da 3.** Entre a fase 2 (o MCP já escreve) e o
corte, template existe nos dois lados e os dois aceitam escrita — é a janela em que uma edição feita na
API Python vira uma lista criada com a receita errada, sem erro em lugar nenhum. Quanto mais curta a
janela, menor a chance; por isso ela vem antes de qualquer feature nova.

---

## 13. Questões em aberto

**Resolvidas em 22/10/2026** (§1.1): níveis de destino (**D2**, folder e space pelo mesmo mecanismo),
bifurcação do porte (**D1**, aposentar o Python) e registro de selo (**D3**, tabela própria).

Abertas:

1. **A leitura de D2** — "folder = space" como *um mecanismo só para os dois níveis* (foi o que assumi) ou
   como *só space, folder não é usado*? Ver a nota em §1.1; a segunda leitura é um estreitamento de uma
   linha.
2. **Quem opera o corte da fase 2b**, e quando. Pôr `/v1/templates|equipes|regras` em 405 é mudança no
   repo Python, não aqui — alguém precisa abrir essa branch lá. Enquanto não acontecer, o escopo tem
   duas fontes da verdade com escrita aberta (§12).
3. **Onde roda o worker de rotinas**, e com que banco — SQLite local (o que D3 viabiliza, por não
   depender do cluster), ou Postgres do grupo (o que arrasta `comAutor`, `audit.anexa` e a migração pelo
   workflow `Apply Migration`)?
4. **Token do ClickUp**: o MCP e o worker usam o mesmo `pk_` da CLI e da API Python? Com a escrita fora
   do Python, os consumidores do balde global de 80 req/min passam a ser **MCP + worker + dashboard**, e
   80 pode ficar apertado durante uma sincronização do dashboard (165–183 s). Se der, token separado para
   o worker é o caminho mais simples — mas aí são dois baldes que não se conhecem, o que só funciona se a
   cota do ClickUp for por token, o que **precisa ser conferido no plano do workspace** (questão que o
   próprio `plano-api.md` deixou aberta).
5. **Allowlist de escrita de produção**: quais spaces entram, e quem define? O padrão proposto é só o
   space de testes `90177957205`.
6. **Templates nativos do ClickUp** (§6.4): entram como importação e atalho, ou ficam fora da v1?
7. **Rollback**: confirmado que estrutura criada pela metade fica **visível e não é apagada
   automaticamente**, com os ids no retorno para limpeza manual? Com containers (D2) o estrago possível
   é maior que no `cucli`, que só criava lista.

---

## 14. Fora de escopo (explícito)

- Dashboard, sincronização de tarefas, cache e snapshots — ficam na API Python (§2).
- Webhooks do ClickUp e integração com Drive/Slack — é o que o `clickup_integration` faz; outro produto.
- Apagar lista, folder, space ou tarefa no ClickUp por ferramenta.
- Rollback automático de criação parcial.
- Editar opção de campo personalizado existente — a API do ClickUp não permite; o `cucli` falha com
  mensagem pedindo para adicionar no ClickUp e rodar de novo, e isso se mantém.
- Status por **nome** em qualquer lugar: classificação é sempre por **tipo** (`open`/`custom`/`done`/
  `closed`), para suportar lista com status próprios.

---

## Fontes dos endpoints verificados

Conferidos na documentação em 22/10/2026, não de memória:

- [Create Folder](https://developer.clickup.com/reference/createfolder) — `POST /v2/space/{space_id}/folder`, corpo `{name, parent_folder_id?}`
- [Create Space](https://developer.clickup.com/reference/createspace) — `POST /v2/team/{team_id}/space`, com `name`, `multiple_assignees` e `features` **obrigatórios**
- [Create Folder from template](https://developer.clickup.com/reference/createfolderfromtemplate) — `POST /v2/space/{space_id}/folder_template/{template_id}`
- [Create List From Template in Folder](https://developer.clickup.com/reference/createfolderlistfromtemplate) · [in Space](https://developer.clickup.com/reference/createspacelistfromtemplate)
- [Get Folder Templates](https://developer.clickup.com/reference/getfoldertemplates) — ids com prefixo `t-`
- **Não existe** endpoint de criar **space** a partir de template — é o que força a composição de §6.3.

Os 16 endpoints já em uso estão na tabela de `clickup-cli/CLAUDE.md`, incluindo os dois não documentados
(`override_statuses` no `PUT /list/{id}` e `POST /list/{id}/field`), verificados em 19/10/2026 no space
de testes.
