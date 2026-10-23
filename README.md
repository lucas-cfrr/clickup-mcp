# clickup-mcp

MCP local (stdio) para criar estrutura no ClickUp a partir de **templates YAML versionados** e de um
cadastro de **selo** (a tabela de tarefas × executores), usando **o token do ClickUp da própria
pessoa**.

Um processo, um arquivo SQLite, **nenhuma porta de rede escutando**. O escopo está em
[`docs/ESCOPO-V3.md`](docs/ESCOPO-V3.md) e o plano de implementação em
[`PLANO-IMPLEMENTACAO.md`](PLANO-IMPLEMENTACAO.md).

> **Estado: fase 0 (fundação).** O que funciona hoje é a ferramenta `meu_acesso`. Selo, templates,
> plano, aplicar e as dashes são as fases 1 a 4 do plano.

## Instalar

```bash
pnpm install
pnpm build          # gera dist/server.js
```

## O token

**Nunca** por ferramenta MCP, e nunca colado numa conversa: um `pk_` digitado no chat entra no
contexto do modelo, no transcript do cliente e no histórico de quem copiou. Em ordem de precedência:

1. `CLICKUP_TOKEN` no bloco `env` da config do host (abaixo);
2. `~/.config/clickup-mcp/token`, **modo 600** — o boot **recusa** modo mais frouxo;
3. nada: a leitura que não depende do ClickUp funciona, e toda escrita recusa dizendo onde pôr o token.

```bash
mkdir -p ~/.config/clickup-mcp
printf '%s' 'pk_SEU_TOKEN' > ~/.config/clickup-mcp/token
chmod 600 ~/.config/clickup-mcp/token
```

A opção 2 é preferível à 1 para uso contínuo: arquivo de config de host é o que acaba em captura de
tela, em repositório e em sincronização de nuvem. E a fronteira, dita em voz alta: **num MCP local,
a segurança do token é a segurança da máquina** — qualquer processo rodando como o mesmo usuário lê
o arquivo. Não há cofre cifrado, de propósito (§2.3 do escopo).

## Acoplar num host

A forma é sempre a mesma — `command` + `args` + `env`. O que muda é o arquivo e a chave.

### Claude Desktop
`Settings > Developer > Edit Config` → `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "clickup": {
      "command": "node",
      "args": ["/home/lucas/clickup_mcp/dist/server.js", "--stdio"],
      "env": { "CLICKUP_WRITE_SCOPE": "space:90177957205" }
    }
  }
}
```

`Developer > Reload MCP Configuration` aplica a mudança sem reiniciar.
`Help > Troubleshooting > Enable Developer Mode` + `Ctrl+Shift+I` abre o inspetor do iframe das apps.

### Claude Code
```bash
claude mcp add clickup -- node /home/lucas/clickup_mcp/dist/server.js --stdio
```

### Cursor
`~/.cursor/mcp.json` (global) ou `.cursor/mcp.json` (projeto), chave `mcpServers`, com
`"type": "stdio"`. Aceita interpolação (`${env:…}`, `${userHome}`).

### VS Code / Copilot
`.mcp.json` na raiz do workspace, ou `~/.copilot/mcp-config.json` — chave `mcpServers` no formato
portável. **`.vscode/mcp.json` ficou depreciado**, e o formato próprio do VS Code usa `servers` em
vez de `mcpServers`: não copiar de um para o outro sem conferir.

O token **não** vai em nenhum desses trechos.

## Desenvolver

```bash
pnpm typecheck
pnpm lint          # oxlint + oxfmt --check
pnpm test
pnpm check         # as guardas: stdout, fronteira do core, segredo, migrações
```

**A armadilha número um:** num servidor stdio, `stdout` é o canal JSON-RPC. Um `console.log` solto
corrompe a conversa com o host, e o sintoma não é um log a mais — é o servidor caindo sem explicação.
O log vai para `stderr` (`src/lib/logger.ts`), e há duas guardas: `pnpm check:stdout` (estática) e
`tests/stdout-limpo.test.ts` (sobe o servidor num processo filho e falha se `stdout` receber byte que
não seja JSON-RPC).

## Teste de dez minutos: as dashes renderizam? (§3.5 do escopo)

**Pendente.** Antes de escrever uma linha de MCP App (fase 4), subir um exemplo oficial em stdio no
Claude Desktop e ver se renderiza:

```json
{ "mcpServers": { "map": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-map", "--stdio"] } } }
```

| Resultado | O que fazer |
|---|---|
| Renderizou | O caminho está aberto; os apps entram na fase 4 como planejado |
| Não renderizou | É o cenário da issue `anthropics/claude-ai-mcp#165`. **Nada do núcleo é afetado** — as ferramentas respondem em texto, que é o contrato. O que **não** se faz é construir um servidor HTTP e uma SPA para contornar |

Quando o teste for feito, anotar aqui o resultado, a versão do Claude Desktop e a do app de exemplo.

- **Data do teste:** _(pendente)_
- **Versão do Claude Desktop:** _(pendente)_
- **Resultado:** _(pendente)_
