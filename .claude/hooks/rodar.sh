#!/bin/sh
# Acha um `node` que RODA nesta máquina e passa o stdin adiante.
#
# Não é zelo: esta máquina é NixOS sem `nix-ld`, e binário pré-compilado para
# Linux genérico morre com "Could not start dynamically linked executable" — foi
# o que tirou o `biome` do repo (ver docs/dependencias.md) e é o risco que o §10
# do PLANO-IMPLEMENTACAO.md já lista. Um hook que não roda é pior que hook
# nenhum: ele falha em silêncio e a sensação de proteção fica.
#
# Uso: .claude/hooks/rodar.sh <script.mjs>
set -eu
for n in node /run/current-system/sw/bin/node /usr/bin/node; do
  if command -v "$n" >/dev/null 2>&1 && "$n" --version >/dev/null 2>&1; then
    exec "$n" "$@"
  fi
done
echo 'harness: nenhum node executável encontrado — os hooks de .claude/ estão inertes' >&2
exit 1
