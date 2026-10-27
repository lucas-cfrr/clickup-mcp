---
description: Roda o portão do CI local (typecheck, lint, as 8 guardas, a suíte) e resume só o que reprovou
allowed-tools: Bash(pnpm *), Bash(node scripts/*), Read, Grep
---

Rode, nesta ordem, parando de reportar o que passou:

```
pnpm typecheck
pnpm lint
pnpm check
pnpm test
```

É exatamente o que `.github/workflows/ci.yml` roda, com o `TZ=America/Sao_Paulo` que o
`vitest.config.ts` já pina.

Resuma **só o que reprovou**: arquivo, linha, e qual decisão o achado contraria. Se tudo passou, uma
linha ("portão limpo: typecheck, lint, 8 guardas e N testes") — relatório longo de sucesso treina a
pessoa a não ler.

Se a suíte falhar com datas deslocadas em bloco, suspeite do fuso antes do cálculo: é a armadilha 4,
e `tests/fuso.test.ts` existe para que a falha diga a verdade.
