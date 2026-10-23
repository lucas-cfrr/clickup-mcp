# Golden files — a especificação executável do porte

Gerados em **23/10/2026** pelo `--dry-run` do `cucli`, antes de existir uma linha de TypeScript.
São a referência da **tarefa 2.6** do [`PLANO-IMPLEMENTACAO.md`](../../PLANO-IMPLEMENTACAO.md): o
`buildPlan` em TS tem de reproduzi-los.

## Como foram gerados, exatamente

| Parâmetro | Valor |
|---|---|
| Repo de origem | `/home/lucas/clickup-cli` no commit **`e353ccc`**, árvore limpa |
| Comando | `python -m cucli list create <template> --var selo=<Selo> --start 2026-11-01 --dry-run` |
| `--start` | **2026-11-01** — fixo, e a escolha **importa**: ver "o mês decide o custo", abaixo |
| `TZ` | **`America/Sao_Paulo`** — obrigatório. `_to_ms` usa **meio-dia local**, então em `TZ=UTC` todo `due_date` sai 3 h diferente e a suíte reprova com cara de bug de cálculo (▲2 do plano) |
| Tabela de equipes | `clickup-cli/templates/equipes.csv` no mesmo commit — 6 linhas × 5 selos |

Para regerar tudo, de dentro de `/home/lucas/clickup-cli`:

```bash
export TZ=America/Sao_Paulo
OUT=/home/lucas/clickup_mcp/tests/golden
for t in box-do-mes conteudo-do-mes posts-instagram videos-youtube; do
  for s in RealPolitik Logos Timeless Psicologia Teste; do
    slug=$(echo "$s" | tr 'A-Z' 'a-z')
    .venv/bin/python -m cucli list create "$t" --var "selo=$s" --start 2026-11-01 --dry-run \
      > "$OUT/$t--$slug.yaml"
  done
done
.venv/bin/python -m cucli list create sprint --var numero=12 --start 2026-11-01 --dry-run > "$OUT/sprint.yaml"
```

## São 21 arquivos, não 25

O plano dizia "5 templates × 5 selos". O `sprint` é o único template **sem `assign_by_team`** e sem
`{{selo}}`: o plano dele não muda de selo para selo, então ele tem **um** golden. 4 × 5 + 1 = 21.

## O mês decide o custo — e a tabela do §8.1 do escopo supõe um mês de 31 dias

Conferido contra estes arquivos, e é a parte que mais vale saber antes da fase 3a:

| Template | Requisições em **nov/2026** (30 dias, 4 quintas) | §8.1 do escopo | Por quê a diferença |
|---|---|---|---|
| `sprint` | **8** | 8 | — |
| `conteudo-do-mes` | **13** | 13 | — |
| `box-do-mes` | **21** | 21 | — |
| `videos-youtube` | **23** | ~28 | `repeat: weekday_of_month` com `weekday: quinta`. Nov/2026 tem **4** quintas; o escopo contou **5**. Cada ocorrência custa 1 + 4 subtarefas |
| `posts-instagram` | **125** | ~129 | `repeat: days_of_month`. Nov/2026 tem **30** dias; o escopo contou **31**. Cada dia custa 1 + 3 subtarefas |

**A fórmula do §8.1 está certa; as constantes é que são de um mês específico.** A fórmula, conferida:

```
requisições = 1 (criar a lista)
            + 1 se houver `statuses`            (o PUT com override_statuses)
            + 1 se houver `custom_fields`       (o GET /list/{id}/field, uma vez, não por campo)
            + 1 por campo que precisar ser criado
            + 1 por tarefa, em qualquer nível
            + 1 por checklist + 1 por item de checklist
```

Consequência para a **tarefa 3a.4**: o critério de pronto não pode ser "a conta bate com
8/13/21/28/129". É **"a conta bate com o número de chamadas que o cliente falso recebeu, para o mês
do teste"** — com fevereiro e um mês de 31 dias entre os casos, porque é justamente aí que uma
fórmula errada passaria desapercebida num mês só.

## O que comparar, e o que não

Os arquivos trazem `assignee_names` com **as strings do `equipes.csv`** (`Gabriela Leal`), enquanto o
v3 guarda `{id, nome, rotulo}` e resolve no cadastro. Então a paridade é em **dois níveis** (▲1 do
plano):

1. o plano **sem** responsáveis — estrutura, ordem, `due_date`/`start_date` em ms, `checklists`,
   `subtasks`, `custom_fields`, `statuses` — tem de ser **idêntico**;
2. os responsáveis, pela projeção `id → rotulo`, têm de dar **exatamente** o `assignee_names` daqui,
   na mesma ordem.
