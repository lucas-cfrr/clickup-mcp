---
description: Confere o portão, monta o commit e imprime o push e o gh pr create para você rodar
allowed-tools: Bash(pnpm *), Bash(git status*), Bash(git diff*), Bash(git log*), Bash(git add*), Bash(git commit*), Bash(git branch*), Read
---

1. `pnpm typecheck && pnpm lint && pnpm check` — se reprovar, pare aqui e mostre o que reprovou. PR
   que nasce vermelho gasta a revisão de alguém com o que a máquina já sabia.
2. Se estiver no `master`, crie branch com nome no padrão do repo: `tipo/frase-curta-em-pt-br`
   (`fix/conferir-selos-acha-selo-normalizado`, `refactor/montar-plano-no-nucleo`).
3. Commit: assunto `escopo: frase em pt-BR`, minúscula, sem ponto final, até 72 caracteres. O corpo
   diz **o que o trabalho revelou**, não o que ele mudou — o diff já diz o que mudou.
4. **Imprima**, sem rodar:

```
git push -u origin <branch>
gh pr create --title "<assunto>" --body "<corpo>"
```

O `push` é da pessoa (B1, §4.4), e o harness recusa se você tentar. Diga que ela pode rodar com `!`
daqui mesmo.

Vale lembrar o que o repo decidiu: o `master` **não** trava push direto, e o CI roda em `push` no
`master` também — então um delta de selo não precisa de PR para valer. PR é para código.
