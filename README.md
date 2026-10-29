# clickup-mcp

MCP local (stdio) para criar estrutura no ClickUp a partir de **templates YAML versionados** e de um
cadastro de **selo** (a tabela de tarefas × executores), usando **o token do ClickUp da própria
pessoa**.

Um processo, um arquivo SQLite, **nenhuma porta de rede escutando**. O escopo está em
[`PROJETO.md`](PROJETO.md), que é escopo (Parte I) e plano (Parte II) num documento só.

> **Estado: fases 0 a 3b fechadas, e a 4b também.** Funcionam selo, templates, `planejar`, `arvore`,
> `aplicar` (assíncrono, retomável, registrado), `conferir_selos`, `manutencao` e
> `consultar_status` — o que está vencido, a vencer e em aberto nos spaces de selo, com a dash
> `status`. Da **fase 4** (as dashes) estão de pé o andaime e a dash do `plano`; faltam as views de
> execução, grade e conferência. Ela foi **destravada em 27/10/2026** pelo teste de dez minutos do
> §3.5 — a última seção deste arquivo.

## Pré-requisitos

| | Versão | Por quê |
|---|---|---|
| Node | **≥ 22.22.0** | o banco é `node:sqlite`, módulo embutido — zero dependência de build nativo |
| pnpm | **11.21.0** | pinado em `packageManager`; o `corepack enable pnpm` já instala o certo |
| git | qualquer recente | `conferir_selos` chama `git` de verdade para saber se o cadastro está sujo ou atrás do remoto |

O repo **fica clonado em disco e continua lá**: `selos/` e `templates/` são lidos da raiz do
checkout em tempo de execução (é a decisão B1 — o cadastro mora em git). Não é um pacote que se
instala global e se esquece.

## Instalar no Windows

Em PowerShell, na pasta onde você guarda código (`C:\Users\<voce>\code`, por exemplo):

```powershell
winget install OpenJS.NodeJS.LTS       # pule se já tiver Node ≥ 22.22
winget install Git.Git                 # pule se já tiver git
corepack enable pnpm

git clone <url-do-repo> clickup-mcp
cd clickup-mcp
pnpm install
pnpm build                             # gera dist\server.js
```

Feche e reabra o terminal depois do `winget` — é o que faz o `PATH` enxergar `node` e `git`.

Daqui em diante, **`<RAIZ>` é o caminho absoluto do clone** — algo como
`C:\Users\<voce>\code\clickup-mcp`. Confira com `(Get-Location).Path`.

Três detalhes de Windows que economizam uma hora de depuração:

1. **Em JSON, a barra invertida é escapada.** `"C:\\Users\\<voce>\\code\\clickup-mcp\\dist\\server.js"`,
   com `\\`. Barra normal (`C:/Users/...`) também funciona e é mais difícil de errar.
2. **Se o host não achar o `node`**, troque `"command": "node"` pelo caminho completo
   (`"C:\\Program Files\\nodejs\\node.exe"`). O host não herda necessariamente o `PATH` do seu
   terminal.
3. **O token vai na config do host, não em arquivo** — a razão está na seção do token, e não é
   preguiça de documentação: a checagem de permissão do arquivo recusa em Windows.

## Instalar no Linux

```bash
corepack enable pnpm

git clone <url-do-repo> ~/code/clickup-mcp
cd ~/code/clickup-mcp
pnpm install
pnpm build          # gera dist/server.js
```

`<RAIZ>` aqui é `/home/<voce>/code/clickup-mcp` (ou o que `pwd` disser). Nos trechos de config do
host, **caminho absoluto**: `~` não é expandido dentro de JSON.

macOS é igual ao Linux, trocando o `winget`/`apt` pelo `brew`.

## Onde ficam os arquivos

O código respeita XDG quando as variáveis existem; quando não existem, cai no `$HOME` — que em
Windows é `C:\Users\<voce>`.

| O que | Windows | Linux |
|---|---|---|
| Banco (cache, registro, balde, trava) | `C:\Users\<voce>\.local\share\clickup-mcp\dados.db` | `~/.local/share/clickup-mcp/dados.db` (ou `$XDG_DATA_HOME`) |
| Backups datados | `...\clickup-mcp\backups\` | `~/.local/share/clickup-mcp/backups/` |
| Arquivo de token | — (ver abaixo) | `~/.config/clickup-mcp/token` (ou `$XDG_CONFIG_HOME`) |
| Selo e templates | `<RAIZ>\selos\`, `<RAIZ>\templates\` | `<RAIZ>/selos/`, `<RAIZ>/templates/` |

Para mover o banco, `CLICKUP_MCP_DB=<caminho>`. Para apontar a raiz do cadastro para outro lugar que
não o do `dist/`, `CLICKUP_MCP_RAIZ=<caminho>`.

## O token

**Nunca** por ferramenta MCP, e nunca colado numa conversa: um `pk_` digitado no chat entra no
contexto do modelo, no transcript do cliente e no histórico de quem copiou. Em ordem de precedência:

1. `CLICKUP_TOKEN` no bloco `env` da config do host;
2. `<config>/clickup-mcp/token`, **modo 600** — o boot **recusa** modo mais frouxo;
3. nada: a leitura que não depende do ClickUp funciona, e toda escrita recusa dizendo onde pôr o token.

### Windows: use a opção 1

```jsonc
"env": { "CLICKUP_TOKEN": "pk_SEU_TOKEN" }
```

A opção 2 **não funciona em Windows hoje**, e é melhor dizer do que deixar descobrir: a checagem é
`modo & 0o077`, e o Node em Windows reporta `0o666` para qualquer arquivo gravável — todo arquivo de
token seria recusado com um conselho de `chmod` que não existe no sistema. Tratar isso direito pede
ACL de NTFS (`icacls`), não bit de permissão POSIX, e está fora do que o código faz por enquanto.

Consequência prática: em Windows, o token mora no `claude_desktop_config.json` (ou equivalente) —
que é exatamente o arquivo que acaba em captura de tela e em sincronização de nuvem. Vale tratá-lo
como segredo: não compartilhar a pasta de config, não versionar.

### Linux: prefira a opção 2

```bash
mkdir -p ~/.config/clickup-mcp
printf '%s' 'pk_SEU_TOKEN' > ~/.config/clickup-mcp/token
chmod 600 ~/.config/clickup-mcp/token
```

Para uso contínuo é melhor que a opção 1, pelo mesmo motivo que torna a opção 1 ruim: arquivo de
config de host é o que acaba em captura de tela, em repositório e em sincronização de nuvem.

E a fronteira, dita em voz alta: **num MCP local, a segurança do token é a segurança da máquina** —
qualquer processo rodando como o mesmo usuário lê o arquivo. Não há cofre cifrado, de propósito
(§2.3 do escopo).

## Acoplar num host

A forma é sempre a mesma — `command` + `args` + `env`. O que muda é o arquivo e a chave.

`CLICKUP_WRITE_SCOPE` é a allowlist de destino de escrita. **Sem ela, o padrão é só o space de
testes**: produção exige configuração explícita, e a forma é `space:<id>`, `folder:<id>` ou
`list:<id>`, separados por vírgula.

`space:` e `folder:` autorizam **criar uma lista nova** dentro deles; `list:<id>` autoriza escrever
numa lista que **já existe** (é o destino da `planejar_avulso`). **O casamento é literal e não há
herança**: liberar `space:X` **não** autoriza `list:Y` dentro de `X`. É deliberado — descobrir se `Y`
está dentro de `X` custaria uma requisição à API e abriria uma porta de escrita que quem escreveu a
env não escreveu. Para escrever numa lista, ponha a lista.

### Claude Desktop

`Settings > Developer > Edit Config` abre a pasta certa:

- **Windows:** `%APPDATA%\Claude\claude_desktop_config.json`
- **Linux:** `~/.config/Claude/claude_desktop_config.json`

Windows:

```json
{
  "mcpServers": {
    "clickup": {
      "command": "node",
      "args": ["C:\\Users\\<voce>\\code\\clickup-mcp\\dist\\server.js", "--stdio"],
      "env": {
        "CLICKUP_TOKEN": "pk_SEU_TOKEN",
        "CLICKUP_WRITE_SCOPE": "space:<id-do-space>"
      }
    }
  }
}
```

Linux:

```json
{
  "mcpServers": {
    "clickup": {
      "command": "node",
      "args": ["/home/<voce>/code/clickup-mcp/dist/server.js", "--stdio"],
      "env": { "CLICKUP_WRITE_SCOPE": "space:<id-do-space>" }
    }
  }
}
```

`Developer > Reload MCP Configuration` aplica a mudança sem reiniciar.
`Help > Troubleshooting > Enable Developer Mode` + `Ctrl+Shift+I` abre o inspetor do iframe das apps.

### Claude Code

```powershell
# Windows
claude mcp add clickup --env CLICKUP_TOKEN=pk_SEU_TOKEN -- node C:\Users\<voce>\code\clickup-mcp\dist\server.js --stdio
```

```bash
# Linux
claude mcp add clickup -- node /home/<voce>/code/clickup-mcp/dist/server.js --stdio
```

### Cursor

`<HOME>\.cursor\mcp.json` (global) ou `.cursor\mcp.json` (projeto), chave `mcpServers`, com
`"type": "stdio"`. Aceita interpolação (`${env:…}`, `${userHome}`) — então
`"${userHome}/code/clickup-mcp/dist/server.js"` serve nos dois sistemas, e `${env:CLICKUP_TOKEN}`
tira o segredo do arquivo.

### VS Code / Copilot

`.mcp.json` na raiz do workspace, ou `<HOME>\.copilot\mcp-config.json` — chave `mcpServers` no
formato portável. **`.vscode/mcp.json` ficou depreciado**, e o formato próprio do VS Code usa
`servers` em vez de `mcpServers`: não copiar de um para o outro sem conferir.

### Conferir que pegou

Peça ao host a ferramenta `meu_acesso`: ela responde quem é o token (sem revelá-lo), qual host está
do outro lado e qual é o escopo de escrita em vigor. É a única ferramenta que funciona **sem** token
— e, sem token, é ela que diz onde pô-lo.

## Desenvolver

```bash
pnpm typecheck
pnpm lint          # oxlint + oxfmt --check
pnpm test
pnpm check         # as 8 guardas: core, stdout, segredo, migrações, templates, cópias, dependências, idioma
pnpm build:apps    # só as dashes (o `pnpm build` já faz isto no fim)
```

As dashes (fase 4) moram em `apps/`, **fora de `src/`**: é o único código deste repo que roda no
navegador, dentro do iframe do host, e não no processo do servidor. O build é um `vite` por view, com
`vite-plugin-singlefile`, e sai em `dist/apps/<view>.html` — **arquivo único, sem nenhuma origem
externa**, porque a CSP do iframe é deny-by-default e recurso externo simplesmente não carrega. A
guarda é `tests/apps.test.ts`, que lê o HTML **construído**: olhar o fonte aprovaria o caso que de
fato acontece, que é o `vite` deixar um chunk de fora.

**Renderizou em 27/10/2026** — o andaime da 4.1, no modo agente do Claude (host `Claude 1.0.0`,
cliente `local-agent-mode-clickup`): handshake fechado, `ontoolresult` entregue, altura de 251 px e o
recurso de 215 KB hidratado. É o mesmo tipo de registro do teste de dez minutos abaixo, e vale pelo
mesmo motivo: é medição, não dedução.

Quando uma dash não aparecer, a primeira pergunta não é "o que quebrou no servidor" e sim "este host
renderiza app?". Quem responde é a ferramenta `diagnostico_de_app`: ela diz se o host declarou a
extensão `io.modelcontextprotocol/ui`, qual o mime do recurso e quais apps estão construídos — e
responde **em texto**, inclusive no Claude Code, que não renderiza app nenhum.

Quem edita este repo pelo **Claude Code** herda o harness de `.claude/`: hooks que recusam, no
momento da escrita, o que o CI reprovaria depois — `console.log` em `src/`, edição em
`tests/golden/`, token com cara de token, `git push` (que é seu, não da ferramenta). `/hooks` lista
o que está ativo, `/guardas` roda o portão inteiro, e `CLAUDE.md` explica cada recusa. Nada disso
substitui o CI: é o mesmo portão, dez minutos mais cedo.

Os testes **só passam com `TZ=America/Sao_Paulo`** — está pinado em `vitest.config.ts` e no CI, então
não é algo a exportar à mão, mas é o que explica a falha se alguém mexer nisso: o cálculo de datas
usa meio-dia **local**, e em UTC a paridade com os golden files reprova com cara de bug de cálculo.

**A armadilha número um:** num servidor stdio, `stdout` é o canal JSON-RPC. Um `console.log` solto
corrompe a conversa com o host, e o sintoma não é um log a mais — é o servidor caindo sem explicação.
O log vai para `stderr` (`src/lib/logger.ts`), e há duas guardas: `pnpm check:stdout` (estática) e
`tests/stdout-limpo.test.ts` (sobe o servidor num processo filho e falha se `stdout` receber byte que
não seja JSON-RPC).

O teste de integração que escreve no ClickUp de verdade fica atrás de `CLICKUP_INTEGRACAO=1`, só no
space de testes, e apaga o que cria.

## Teste de dez minutos: as dashes renderizam? (§3.5 do escopo)

**Feito em 27/10/2026: renderizou.** O teste era, antes de escrever uma linha de MCP App (fase 4),
subir um exemplo oficial em stdio no Claude Desktop e ver se renderiza:

```json
{ "mcpServers": { "map": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-map", "--stdio"] } } }
```

| Resultado | O que fazer |
|---|---|
| Renderizou | O caminho está aberto; os apps entram na fase 4 como planejado |
| Não renderizou | É o cenário da issue `anthropics/claude-ai-mcp#165`. **Nada do núcleo é afetado** — as ferramentas respondem em texto, que é o contrato. O que **não** se faz é construir um servidor HTTP e uma SPA para contornar |

O registro do teste, que é o critério de pronto da tarefa 0.8:

- **Data do teste:** 27/10/2026
- **Versão do Claude Desktop:** 3.6556.2 (Linux)
- **Versão do app de exemplo:** `@modelcontextprotocol/server-map` 2.0.4 (via `npx -y`)
- **Resultado:** **Renderizou.** O widget `show-map` apareceu embutido na conversa e é
  **interativo** — o globo responde a arrasto. Ou seja: MCP App em servidor **stdio** funciona no
  Desktop, o cenário da issue `anthropics/claude-ai-mcp#165` não se aplica, e **a fase 4 está
  destravada**
