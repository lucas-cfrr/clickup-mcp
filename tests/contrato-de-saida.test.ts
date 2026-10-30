/**
 * **A guarda que faltava: `structuredContent` tem de satisfazer o `outputSchema`
 * que o próprio servidor declara.**
 *
 * Ela nasceu de um defeito real (27/10/2026): `custoDoPlano` devolvia
 * `custo.segundos` e o `CUSTO` de `tools/templates.ts` não o declarava. O `zod`
 * virou `additionalProperties: false` no schema publicado, o host validou a
 * resposta contra ele e **descartou a resposta inteira** — sem `plan_hash`, o
 * `aplicar` recusava, e não havia outro caminho para criar.
 *
 * Por que 383 testes não pegaram: todos chamam `planejar()` **direto**, e aí o
 * `outputSchema` nunca entra na conta. O defeito só existe na travessia da
 * fronteira do protocolo — então a guarda tem de atravessá-la de verdade, num
 * processo filho, como o `tests/stdout-limpo.test.ts` faz com o `stdout`.
 *
 * Roda a partir de `src/` (e não de `dist/`) de propósito: um `dist` velho faria
 * a guarda aprovar código que não é o que está no repositório.
 */
import { spawn } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const RAIZ = new URL('..', import.meta.url).pathname;

/**
 * As leituras, com argumentos que valem no repo como ele está. Ferramenta que
 * **escreve** fica fora: esta guarda não cria nada no ClickUp nem no cadastro.
 */
const LEITURAS: Readonly<Record<string, Record<string, unknown>>> = {
  meu_acesso: {},
  listar_selos: {},
  ler_selo: { selo: 'teste' },
  listar_templates: {},
  ler_template: { template: 'box-do-mes' },
  validar_template: {},
  planejar: { template: 'box-do-mes', selo: 'teste', start: '2026-11-01' },
  // `planejar_avulso` com `confirmar: false` — e o campo é **obrigatório** no
  // `inputSchema`, então omiti-lo aqui faria o host recusar a chamada antes de
  // chegar ao handler. Nesse modo ela não escreve nada, e é justamente o modo em
  // que o `outputSchema` precisa valer: um campo a mais no estruturado faz o host
  // descartar a resposta inteira, e com ela o `plan_hash` — sem o qual não há
  // como confirmar. O destino é o space de testes, a allowlist padrão.
  planejar_avulso: {
    confirmar: false,
    destino: 'space:90177957205',
    lista: 'Guarda do contrato de saída',
    tarefa: {
      nome: 'Pedido do cliente',
      descricao: 'o briefing',
      vence_em: '2026-12-01',
      subtarefas: [{ nome: 'Copy', vence_em_dias: -2 }],
    },
  },
  minhas_execucoes: {},
  diagnostico_de_app: {},
  // Sem token no CI ela recusa, e recusa é resposta legítima aqui — o que esta
  // linha afirma é que a ferramenta da 4b.3 existe, está registrada e não
  // derruba a conversa. O `outputSchema` dela é conferido em tests/status.test.ts,
  // contra uma varredura falsa, que é o único jeito de exercitá-lo sem rede.
  consultar_status: {},
  // Fase 4d: a prévia da cobrança. Sem token ela recusa (e recusa é resposta
  // legítima aqui), mas o `selo` é obrigatório de propósito — `{}` é RECUSA na
  // borda, não "todos os selos", e esta linha também afirma isso: se um dia ela
  // passar a aceitar chamada ampla, é aqui que a omissão vai aparecer.
  planejar_cobranca: { selo: 'teste' },
};

interface Divergencia {
  readonly tipo: 'sobrando' | 'faltando';
  readonly campo: string;
}

interface Esquema {
  readonly type?: string;
  readonly properties?: Record<string, Esquema>;
  readonly required?: readonly string[];
  readonly additionalProperties?: boolean | Esquema;
  readonly items?: Esquema;
}

/**
 * Campo que o código põe e o schema não declara (quando ele é fechado), e campo
 * obrigatório que o código não põe. É o subconjunto de JSON Schema que o `zod`
 * gera para estas saídas — não pretende ser um validador completo.
 */
function divergencias(valor: unknown, esquema: Esquema | undefined, caminho = ''): Divergencia[] {
  if (esquema === undefined) return [];
  const achados: Divergencia[] = [];

  if (esquema.type === 'object' && valor !== null && typeof valor === 'object' && !Array.isArray(valor)) {
    const props = esquema.properties ?? {};
    for (const [chave, dentro] of Object.entries(valor as Record<string, unknown>)) {
      if (chave in props) achados.push(...divergencias(dentro, props[chave], `${caminho}.${chave}`));
      else if (esquema.additionalProperties === false) {
        achados.push({ tipo: 'sobrando', campo: `${caminho}.${chave}` });
      }
    }
    for (const chave of esquema.required ?? []) {
      if (!(chave in (valor as Record<string, unknown>))) {
        achados.push({ tipo: 'faltando', campo: `${caminho}.${chave}` });
      }
    }
  }

  if (esquema.type === 'array' && Array.isArray(valor)) {
    valor.forEach((v, i) => achados.push(...divergencias(v, esquema.items, `${caminho}[${i}]`)));
  }

  return achados;
}

interface Ferramenta {
  readonly name: string;
  readonly outputSchema?: Esquema;
}

/** Uma conversa JSON-RPC só: lista as ferramentas e chama cada leitura. */
async function conversar(): Promise<{
  ferramentas: readonly Ferramenta[];
  saidas: Map<string, { estruturado?: unknown; isError?: boolean }>;
}> {
  const filho = spawn('node', ['--experimental-strip-types', 'src/server.ts'], {
    cwd: RAIZ,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const respostas = new Map<number, Record<string, never>>();
  let buf = '';
  filho.stdout.setEncoding('utf8').on('data', (d: string) => {
    buf += d;
    for (;;) {
      const i = buf.indexOf('\n');
      if (i < 0) break;
      const linha = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!linha) continue;
      const msg = JSON.parse(linha) as { id?: number };
      if (typeof msg.id === 'number') respostas.set(msg.id, msg as never);
    }
  });
  // O log do servidor vai para `stderr` (armadilha 1). Ele não entra na asserção
  // — mas guardar as últimas linhas é o que faz "o servidor não respondeu" dizer
  // POR QUE não respondeu, em vez de deixar quem lê adivinhar.
  let erroDoFilho = '';
  filho.stderr.on('data', (d: Buffer) => {
    erroDoFilho = (erroDoFilho + d.toString()).slice(-2000);
  });

  // Morrer e ficar mudo são diagnósticos OPOSTOS, e tratá-los como um só é o que
  // fazia esta guarda reprovar com a frase errada. Servidor que quebra no boot
  // sai com código e deixa rastro no `stderr`: isso é defeito, e a falha tem de
  // ser imediata. Servidor VIVO e sem resposta, com a suíte rodando 24 arquivos
  // em 8 núcleos, é fome de CPU — e aí o que se espera é mais tempo, não outra
  // conclusão.
  let saiu: { codigo: number | null; sinal: string | null } | undefined;
  filho.on('exit', (codigo, sinal) => {
    saiu = { codigo, sinal };
  });

  const enviar = (o: unknown) => filho.stdin.write(`${JSON.stringify(o)}\n`);
  const esperar = async (id: number): Promise<Record<string, never>> => {
    // 50 s contra os 60 s do `it`: o prazo existe para virar frase legível, não
    // para medir desempenho. O boot custa ~350 ms numa máquina ociosa — se
    // estourar isto com o filho vivo, o que faltou foi CPU, e a frase diz isso.
    const ate = Date.now() + 50_000;
    while (Date.now() < ate) {
      const r = respostas.get(id);
      if (r !== undefined) return r;
      if (saiu !== undefined) {
        throw new Error(
          `o servidor MORREU antes de responder o id ${id} ` +
            `(código ${saiu.codigo}, sinal ${saiu.sinal}) — isto é defeito de boot.\n` +
            `stderr do filho:\n${erroDoFilho}`,
        );
      }
      await new Promise((s) => setTimeout(s, 25));
    }
    throw new Error(
      `o servidor continuava VIVO e mudo 50 s depois, sem responder o id ${id}. ` +
        `O boot custa ~350 ms ocioso, então isto é máquina saturada, não protocolo — ` +
        `rode este arquivo sozinho para confirmar.\nstderr do filho:\n${erroDoFilho}`,
    );
  };

  try {
    enviar({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'claude-code', version: '0' },
      },
    });
    await esperar(1);
    enviar({ jsonrpc: '2.0', method: 'notifications/initialized' });

    enviar({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const lista = (await esperar(2)) as unknown as { result: { tools: readonly Ferramenta[] } };
    const ferramentas = lista.result.tools;

    const saidas = new Map<string, { estruturado?: unknown; isError?: boolean }>();
    let id = 10;
    for (const [nome, args] of Object.entries(LEITURAS)) {
      const meu = id++;
      enviar({ jsonrpc: '2.0', id: meu, method: 'tools/call', params: { name: nome, arguments: args } });
      const r = (await esperar(meu)) as unknown as {
        result?: { structuredContent?: unknown; isError?: boolean };
      };
      saidas.set(nome, {
        estruturado: r.result?.structuredContent,
        ...(r.result?.isError === undefined ? {} : { isError: r.result.isError }),
      });
    }
    return { ferramentas, saidas };
  } finally {
    filho.kill();
  }
}

describe('o contrato de saída das ferramentas', () => {
  it('toda leitura devolve `structuredContent` que satisfaz o `outputSchema` declarado', async () => {
    const { ferramentas, saidas } = await conversar();

    // Se um nome desta lista deixar de existir, é erro de teste, não de produto.
    for (const nome of Object.keys(LEITURAS)) {
      expect(
        ferramentas.some((f) => f.name === nome),
        `a ferramenta '${nome}' não está mais na lista`,
      ).toBe(true);
    }

    const problemas: string[] = [];
    for (const f of ferramentas) {
      const saida = saidas.get(f.name);
      if (saida === undefined) continue;
      // Recusa é resposta legítima (sem token, cache vazio): ela não tem
      // `structuredContent` para conferir.
      if (saida.isError === true || saida.estruturado === undefined) continue;

      for (const d of divergencias(saida.estruturado, f.outputSchema)) {
        problemas.push(
          d.tipo === 'sobrando'
            ? `${f.name}: devolve '${d.campo}', que o outputSchema não declara ` +
                '(o host DESCARTA a resposta inteira)'
            : `${f.name}: o outputSchema exige '${d.campo}', que a resposta não traz`,
        );
      }
    }

    expect(problemas, `\n  ${problemas.join('\n  ')}\n`).toEqual([]);
  }, 60_000);

  it('o `custo` do planejar traz `segundos`, que é o defeito de 27/10 virado teste', async () => {
    const { ferramentas, saidas } = await conversar();
    const esquema = ferramentas.find((f) => f.name === 'planejar')?.outputSchema;
    const custo = esquema?.properties?.['custo'];

    // O número existe na resposta...
    const estruturado = saidas.get('planejar')?.estruturado as { custo?: { segundos?: unknown } };
    expect(typeof estruturado.custo?.segundos).toBe('number');
    // ...e é declarado, que é a metade que faltava.
    expect(Object.keys(custo?.properties ?? {})).toContain('segundos');
  }, 60_000);
});
