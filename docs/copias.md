# Cópias de arquivos de outros repos

O risco do repo próprio é a **deriva silenciosa**: um arquivo copiado do `barca-db` que conserta um
bug lá e continua errado aqui, sem ninguém notar. A mitigação é barata e é esta lista, mais um
cabeçalho `origem: …@ <data>` dentro de cada arquivo copiado.

Com o v3 a lista caiu de ~10 arquivos para 1, porque sessão, papéis, SSO, trilha de autoria e
migrations de banco compartilhado saíram do escopo inteiros (§9.1).

| Arquivo aqui | Origem | Copiado em | O que mudou na cópia |
|---|---|---|---|
| `scripts/check-migration-numbering.mjs` | `barca-db` `scripts/dev/check-migration-numbering.mjs` | 23/10/2026 | Caminho (`schema/alteracoes/`) e mensagem em pt-BR |

**Não são cópias, são reimplementações** — e por isso não entram na lista: `src/lib/logger.ts` (o do
`parking` escreve em `stdout`, que aqui é proibido), `src/lib/db.ts` (os pragmas são os mesmos, o
resto não), e os outros três `scripts/check-*.mjs` (inspirados no `fast-gates`, escritos aqui).

O porte do `cucli` (Python → TypeScript) também não é cópia: é porte 1:1 com teste de paridade por
golden file, que é uma garantia mais forte que um cabeçalho de origem. Ver `tests/golden/README.md`.
