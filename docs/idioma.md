# Idioma — a regra, como ela ficou, e por que ela mudou

**DECIDIDO em 27/10/2026.** A regra em vigor:

> **Prosa em pt-BR. Identificador em pt-BR, exceto quando o nome vem de fora** — função portada do
> `cucli` (para a paridade ser rastreável), campo do contrato MCP ou da API do ClickUp, e idioma da
> biblioteca. Nome e descrição de ferramenta MCP são prosa, em pt-BR, porque é o que o modelo lê
> para decidir.

A pergunta que decide um caso novo é uma, e é verificável de fora: **este nome vem de fora?** Se vem,
mantenha o nome de lá — `space_id` não vira `id_do_espaco`. Se não vem, pt-BR.

## O que havia antes, e o que a medição mostrou

A §9.3 pedia **"prosa em PT-BR, identificador em inglês, sem os dois no mesmo arquivo"**, e anotava
na própria tabela que a guarda era "revisão + `CLAUDE.md`" — **sem guarda automática, nem no
`barca-db`**. Ao escrever `scripts/check-idioma.mjs`, a metade do identificador foi medida contra o
repo em vez de suposta.

256 identificadores exportados em `src/`. Em pt-BR: **251**. Os cinco restantes, com nome e motivo:

| Identificador | Onde | Por que está em inglês |
|---|---|---|
| `buildPlan` | `core/template/plano.ts` | É o `build_plan` do `cucli` (`cucli/core/templates.py:119`). O nome é a rastreabilidade da paridade |
| `toMs` | `core/template/datas.ts` | É o `_to_ms` (`templates.py:86`) — o do meio-dia local, a armadilha 4 |
| `render` | `core/template/placeholders.ts` | É o `render` (`placeholders.py:11`) |
| `planHash` | `core/plano/hash.ts` | `plan_hash` é **campo do contrato MCP**: é o que `aplicar` exige e recusa quando falta |
| `logger` | `lib/logger.ts` | É o idioma do `pino`, e trocar o nome não melhora nada |

Os cinco têm o **mesmo** motivo, e o motivo não é descuido: é o nome vir de fora. Fora dessa lista, o
que parece inglês é termo de domínio da API usado como cabeça de um composto em pt-BR —
`SpaceDoClickUp`, `ListaDoClickUp`, `WorkspaceDoClickUp`, `TemplateEmDisco`, `StatusDaExecucao`,
`NomeDeHost`, `SPACE_DE_TESTES`.

## Por que a regra mudou, e não o código

Cumprir a regra antiga custaria renomear 251 identificadores — e, no caminho, apagar exatamente a
rastreabilidade que `buildPlan` e `toMs` carregam contra o Python, que é o que a paridade por golden
file existe para proteger. A regra antiga descrevia um alvo que o repo não quer.

A alternativa descartada foi **renomear para inglês em PR separado, com a paridade como rede**. O que
a descartou não foi o esforço: foi que o resultado seria pior em algo que importa (ninguém olha
`toMs` e acha `_to_ms` depois), para ganhar consistência com uma frase, não com um leitor.

Vale dizer o que **não** mudou: os escopos v1 e v2, hoje só no histórico do git, ficaram com a redação antiga, de
propósito — são versões superadas, e reescrevê-las seria apagar o registro de que a regra foi outra.
A §9.3 do `PROJETO.md` e o `CLAUDE.md`, que são os documentos em vigor, estão atualizados.

## O que `check-idioma.mjs` faz, em uma frase

Cobre a **prosa**, que é a metade automatizável. Por bloco de comentário, tira trecho entre crases e
URL, conta palavra funcional inglesa (`the`, `and`, `with`, `this`, `from`, `when`, `which`,
`should`, `because`, …) e reprova em **3 ou mais**. O limiar foi calibrado com
`node scripts/check-idioma.mjs --medir`, que lista os blocos por contagem: no repo de 27/10/2026 o
pior bloco tem **1**, e um parágrafo em inglês plantado dá **10**. A saída de emergência é
`// idioma: en` na primeira linha do bloco, para citar mensagem de API, título de issue ou
documentação alheia.

O identificador continua sendo **revisão**, e agora a revisão tem uma pergunta em vez de um
adjetivo: *vem de fora?*
