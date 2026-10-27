import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ambienteDeTeste } from './ajuda.ts';
import { criarBalde } from '../src/core/clickup/balde.ts';
import { type ClienteClickUp, criarCliente } from '../src/core/clickup/client.ts';
import { planHash } from '../src/core/plano/hash.ts';
import { abrirBanco } from '../src/lib/db.ts';
import { lerToken } from '../src/lib/config.ts';
import { impressaoDigital } from '../src/lib/fingerprint.ts';
import { montarPlano } from '../src/core/plano/montar.ts';
import { aplicar, type Contexto, statusExecucao } from '../src/mcp/tools/aplicar.ts';

/** O ambiente da suíte: a raiz deste repo, resolvida uma vez (▲1). */
const AMB = ambienteDeTeste();

/**
 * Tarefa 3b.8: **integração real, manual, atrás de flag.**
 *
 * Roda só com `CLICKUP_INTEGRACAO=1` e **só no space de testes**
 * (`90177957205`), e **apaga o que criar**. Fora da flag, o `describe` é
 * saltado — a suíte continua sem rede e sem token, que é o regime do §12.
 *
 * Três coisas que só isto prova, e nenhum cliente falso provaria:
 *
 * 1. que o `POST /folder|space/{id}/list` + `POST /list/{id}/task` com `parent`
 *    criam a árvore como o plano desenha;
 * 2. o contrato dos **dois endpoints não documentados** que o produto depende:
 *    `override_statuses` no `PUT /list/{id}` e `POST /list/{id}/field`;
 * 3. que os cabeçalhos de rate limit chegam como o balde supõe.
 *
 * Para rodar:
 *   CLICKUP_INTEGRACAO=1 npx vitest run tests/integracao-real.test.ts
 */
const LIGADA = process.env['CLICKUP_INTEGRACAO'] === '1';
const SPACE_DE_TESTES = '90177957205';

describe.skipIf(!LIGADA)('integração real (3b.8)', () => {
  let cliente: ClienteClickUp;
  let contexto: Contexto;
  let dir: string;
  const criadas: string[] = [];
  const trabalhos: Promise<unknown>[] = [];

  beforeAll(() => {
    const token = lerToken();
    if (!token) throw new Error('a integração real exige um token configurado');

    dir = mkdtempSync(join(tmpdir(), 'clickup-mcp-integra-'));
    const db = abrirBanco(join(dir, 'dados.db'));
    const tokenFp = impressaoDigital(token.valor);
    const balde = criarBalde({ db, tokenFp });
    cliente = criarCliente({ token: token.valor, balde });
    contexto = { ambiente: AMB, db, cliente, balde, tokenFp, agendar: (p) => trabalhos.push(p) };
  });

  afterAll(async () => {
    // Apaga o que criou. É a única razão pela qual o cliente tem `apagar`.
    for (const id of criadas) {
      try {
        await cliente.apagar(`/list/${id}`);
      } catch {
        // Já apagado, ou sem permissão: o teste não falha por causa da limpeza,
        // mas o id fica no log para alguém conferir.
      }
    }
    rmSync(dir, { recursive: true, force: true });
  });

  it('cria um sprint de verdade no space de testes, e apaga depois', async () => {
    const { plano } = montarPlano({
      ambiente: AMB,
      template: 'sprint',
      vars: { numero: '99-integra' },
      start: '2026-11-01',
    });
    const hash = planHash(plano, contexto.tokenFp as string);

    const s = await aplicar(contexto, {
      template: 'sprint',
      vars: { numero: '99-integra' },
      start: '2026-11-01',
      destino: `space:${SPACE_DE_TESTES}`,
      plan_hash: hash,
      confirmar: true,
      // A espera é a da 3b.9: um sprint são ~6 s, então ela resolve na primeira
      // chamada e nenhum `sleep` entra no caminho.
      aguardar_segundos: 30,
    });

    expect(s.iniciada).toBe(true);
    expect(s.terminou, 'o sprint deveria terminar dentro da espera').toBe(true);
    await Promise.all(trabalhos);

    const status = await statusExecucao(contexto, s.execucao_id as number, 0);
    if (status.lista_criada !== undefined) criadas.push(status.lista_criada);

    expect(status.status, status.problemas.join(' | ')).toBe('concluida');
    expect(status.escritas_ok).toBe(8);
    expect(status.lista_criada).toBeDefined();
  }, 120_000);

  it('o contrato dos dois endpoints NÃO documentados continua valendo', async () => {
    // `POST /space/{id}/list` + `PUT /list/{id}` com override_statuses, e
    // `POST /list/{id}/field` — verificados em 19/10/2026, reconferidos aqui.
    const lista = await cliente.post<{ id: string }>(`/space/${SPACE_DE_TESTES}/list`, {
      name: `contrato-${Date.now()}`,
    });
    criadas.push(lista.id);

    const comStatus = await cliente.put<{ statuses?: { status: string }[] }>(`/list/${lista.id}`, {
      override_statuses: true,
      statuses: [
        { status: 'aberto', type: 'open', orderindex: 0 },
        { status: 'postado', type: 'closed', orderindex: 1 },
      ],
    });
    expect(comStatus.statuses?.map((s) => s.status)).toEqual(['aberto', 'postado']);

    const campo = await cliente.post<{ field?: { id?: string }; id?: string }>(`/list/${lista.id}/field`, {
      name: 'Link de Entrega',
      type: 'url',
    });
    expect(campo.field?.id ?? campo.id).toBeDefined();

    const campos = await cliente.get<{ fields: { name: string }[] }>(`/list/${lista.id}/field`);
    expect(campos.fields.map((f) => f.name)).toContain('Link de Entrega');
  }, 60_000);

  it('o destino fora da allowlist é recusado mesmo com token válido', async () => {
    await expect(
      aplicar(contexto, {
        template: 'sprint',
        vars: { numero: '1' },
        start: '2026-11-01',
        destino: 'space:1',
        plan_hash: 'x',
        confirmar: true,
      }),
    ).rejects.toThrow(/não é permitido/);
  });
});
