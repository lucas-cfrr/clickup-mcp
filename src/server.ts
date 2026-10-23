#!/usr/bin/env node
/**
 * O ponto de entrada. `node dist/server.js --stdio` é o que vai na config do
 * host (§9.4) — a flag é aceita e ignorada, porque stdio é o único transporte.
 *
 * NADA aqui escreve em `stdout`: num servidor stdio, `stdout` é o canal
 * JSON-RPC (§2.2).
 */
import { iniciar } from './mcp/server.ts';

iniciar();
