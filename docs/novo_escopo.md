# Escopo MCP CLICKUP

Criacao de um mcp para interagir com o Clickup conforme requisitos a seguir

## Templates
Seguindo `/home/lucas/clickup-cli/templates` em formato yaml
Os templates devem permitir variaveis por selo

## Selo
Uma tabela com tarefas e executores em cada selo
Deve ser possivel adicionar remover tarefas a pessoas atribuidas a esses selos.

Aqui, avalie qual a melhor forma de implementar isso. Salvar o id de pessoa no clickup ou o nome (e atribuir a tarefa a ela conforme busca por nome)

## Autenticacao
Use Autenticacao do google sso seguindo os padroes de `/home/lucas/barca-db/apps/parking`.
Para fazer acoes, o usuario deve informar seu token do click para usar a api

## Banco 
Assim como o parking, use sqlite, mas uma auditoria mais completa, quem tomou acoes, quando...

## Arquitetura 
Siga os padroes e convencoes do barca-db


---

## Alteração de escopo — 23/10/2026

Deve ser um **MCP local**. Então:

- **Autenticação não importa muito**, ficando restrito apenas ao token do ClickUp da pessoa.
- O **dashboard para serviços externos não faz mais sentido** neste escopo: vai para outro projeto.
- O que pode ser mantido são as **dashes no Claude**, visto que tem suporte — informação **conferida
  em 23/10/2026**: MCP Apps é extensão oficial do protocolo e renderiza no **Claude Desktop**,
  inclusive a partir de servidor **local stdio**; **não** renderiza no Claude Code (terminal).

O desenho que atende isso está no [`ESCOPO-V3.md`](ESCOPO-V3.md) (§3 para as dashes, com as fontes).
