---
description: Aplica um delta no cadastro de selo mostrando antes quais tarefas a linha casa, e para antes do push
argument-hint: "<selo> <linha> <pessoa>"
allowed-tools: Read, Edit, Bash(pnpm check*), Bash(git status*), Bash(git diff*), Bash(git add*), Bash(git commit*)
---

Delta pedido: $ARGUMENTS

Chame o subagente `escriba-de-selo`. Antes de qualquer escrita, ele precisa **mostrar o casamento**:
quais tarefas dos 5 templates a linha casa e quem passa a entrar nelas. O casamento é por "contém" —
`Copy` casa com `Copy`, `Copywriting` e `Copy Combo` —, e a visibilidade é o que compensa isso.

Depois: `pnpm check:templates`, e **um** commit no formato `selo(<selo>): + <Nome> em <Linha>`.

Pare no commit. O `push` é da pessoa: imprima o comando para ela rodar com `!`, e diga que a grade só
é a mesma para todos depois do `git pull` de quem vai usá-la.

Se `selos/selos.yaml` estiver sujo no git, **recuse o delta** e diga o que está sujo — é a mesma
recusa que a ferramenta `atribuir_pessoa` faz, e pelo mesmo motivo: delta sobre arquivo sujo não é
reproduzível.
