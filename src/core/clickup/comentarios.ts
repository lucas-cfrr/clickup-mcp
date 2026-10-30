/**
 * Fase 4d: o comentário que **cobra**, e a única escrita deste repo que não
 * cria tarefa.
 *
 * O corpo foi **medido** contra a API real em 29/10/2026, cinco variantes, e o
 * registro está no comentário da issue #23. O que a medição fixou, e que este
 * arquivo respeita:
 *
 * 1. **A menção existe por campo não documentado**, nas duas formas que
 *    resolveram: `{text, type: 'tag'}` e `{text, attributes: {advanced: {id,
 *    type: 'user'}}}`. **A variante em uso é a `tag`**, por decisão de
 *    30/10/2026 depois da primeira rodada real: a `advanced` não marcou a pessoa
 *    como se esperava no ClickUp. A forma enviada é a que o `GET` da medição
 *    mostrou (`{"text":"@Lucas Ferreira","type":"tag"}`) — o corpo do `POST`
 *    dessa variante **não** ficou registrado na issue e o script da medição não
 *    existe mais, então é o ensaio real que a confirma.
 * 2. **E o que a escolha custa, escrito porque foi medido:** na `tag` o `user`
 *    enviado **não volta** no `GET`, então não há id para conferir — a
 *    verificação passa a ser "o bloco voltou como menção, com o mesmo texto", e
 *    não "a pessoa certa está dentro". E o `comment_text` saiu **fora de ordem**
 *    (`", essa tarefa já foi concluída?@Lucas Ferreira"`), o que importa porque é
 *    ele que vai para a notificação e para o e-mail.
 * 3. **`comment` e `comment_text` são exclusivos.** Mandando os dois, a resposta
 *    veio com três blocos e a frase duas vezes. Vai **um**, e há teste afirmando
 *    que o corpo enviado não tem `comment_text`.
 *
 * E o que a medição **não** respondeu, com a consequência assumida aqui:
 *
 * - **Se a notificação chega.** A rodada mencionou a própria pessoa do token, e
 *   o ClickUp não notifica ninguém dos próprios atos. O corpo vai **só com os
 *   blocos**, sem o `assignee` — que é o único caminho documentado que notifica,
 *   mas é uma variante **não medida**, e a lição 3 acima é que misturar campos
 *   neste endpoint não é neutro. Enquanto isso não for medido com outra pessoa,
 *   a resposta da ferramenta diz **"menção postada, notificação não
 *   conferida"** — nunca "cobrado" sem base.
 * - **Se o `POST` ecoa os blocos.** A medição conferiu pelo `GET`; do `POST` só
 *   o 200 ficou registrado. Daí o eco ser lido da resposta do `POST` **quando
 *   vier** (é de graça) e, quando não vier, a conferência ficar atrás do
 *   `conferir_no_clickup`, que custa uma requisição por cobrança.
 *
 * A guarda que nasce disso: `mencao_resolvida` é gravada em `cobrancas`. A
 * menção mora num campo não documentado, e o ClickUp pode trocá-la sem avisar —
 * com a coluna, o dia em que ela virar texto puro aparece **no registro**, em vez
 * de aparecer como cobrança que ninguém viu.
 */
import { ErroDoClickUp } from './client.ts';
import type { ClienteClickUp } from './client.ts';
import type { Mencionavel } from './tarefas.ts';

/** A pergunta, depois das menções. É ela que a pessoa lê na notificação. */
export const PERGUNTA = ', essa tarefa já foi concluída?';

/**
 * O texto da menção, que **é** a marcação nesta variante: `@` mais o `username`.
 *
 * O tipo é `Mencionavel`, e não `Responsavel`, de propósito: o `nome` de um
 * responsável cai em `id 101` quando a API não traz `username`, e `@id 101` sai
 * como comentário publicado que não marca ninguém — irreversível. Quem não tem
 * `username` é descartado na seleção (`cobranca.ts`), e aqui o compilador é que
 * garante que ninguém reintroduz o `nome` de queda.
 */
export const mencaoDe = (p: Mencionavel): string => `@${p.username}`;

/**
 * O corpo do `POST`, puro e testável — `unknown` porque o que sai daqui é
 * payload de API, não tipo do domínio.
 *
 * Duas pessoas viram **dois blocos de menção** no mesmo comentário, separados
 * por `', '`: um comentário, uma pergunta, as duas mencionadas.
 *
 * **O id da pessoa não vai no corpo**, e é consequência direta da variante
 * `tag`: ela marca pelo texto. O id continua existindo em `cobrancas` — é ele
 * que o registro guarda —, mas o que o ClickUp recebe para resolver a menção é o
 * `@` mais o nome, o que faz do `username` da varredura a única coisa que decide
 * se a pessoa certa é marcada.
 */
export function corpoDaCobranca(pessoas: readonly Mencionavel[]): unknown {
  const blocos: { text: string; type?: string }[] = [];
  pessoas.forEach((p, i) => {
    if (i > 0) blocos.push({ text: ', ' });
    blocos.push({ text: mencaoDe(p), type: 'tag' });
  });
  blocos.push({ text: PERGUNTA });

  // `notify_all: false` é explícito: ele controla se **quem comentou** recebe a
  // notificação, e notificar a si mesmo numa rodada de 25 cobranças é 25 avisos
  // inúteis. Os responsáveis e watchers são notificados de todo jeito.
  return { comment: blocos, notify_all: false };
}

/** O que uma cobrança devolve, no vocabulário de estado do §8.8. */
export interface ResultadoDaCobranca {
  readonly estado: 'ok' | 'erro' | 'incerto';
  readonly commentId: string | undefined;
  /**
   * A menção voltou **como menção** do outro lado? `undefined` é **não
   * conferido**, e é diferente de `false` — que é o bloco tendo virado texto
   * comum. Na variante `tag` isto não afirma *qual* pessoa foi marcada: o id não
   * volta, e o que se confere é o bloco e o texto dele.
   */
  readonly mencaoResolvida: boolean | undefined;
  readonly http: number | undefined;
  readonly erro: string | undefined;
}

/**
 * O `POST` da cobrança, com o estado já classificado.
 *
 * **Classificar aqui, e não na borda**, é o que mantém a política do §8.8 num
 * lugar só: `POST` **não repete** (e isso é de graça — `criarCliente` decide por
 * `metodo !== 'POST'`), e rede caída ou 5xx é `incerto`, pelo mesmo critério que
 * `src/core/aplicar.ts` usa. Um 4xx não postou nada e é `erro`.
 *
 * `incerto` **consome o teto** de uma cobrança por tarefa, lá na borda, e essa é
 * a decisão central da fase: comentário que talvez saiu é pergunta que talvez
 * chegou, e repetir é o dano que a ferramenta existe para não causar.
 */
export async function postarComentario(opcoes: {
  readonly cliente: ClienteClickUp;
  readonly taskId: string;
  readonly pessoas: readonly Mencionavel[];
  /** Conferir a menção com um `GET` quando o `POST` não ecoar os blocos. */
  readonly conferir?: boolean | undefined;
}): Promise<ResultadoDaCobranca> {
  const mencoes = opcoes.pessoas.map(mencaoDe);

  let resposta: Record<string, unknown>;
  // O status vem **observado**, não assumido: `cobrancas.http` é coluna de
  // procedência append-only, e um `201` gravado como `200` é incorrigível depois.
  let status: number;
  try {
    const r = await opcoes.cliente.postComStatus<Record<string, unknown>>(
      `/task/${opcoes.taskId}/comment`,
      corpoDaCobranca(opcoes.pessoas),
    );
    resposta = r.dados;
    status = r.status;
  } catch (erro) {
    if (erro instanceof ErroDoClickUp) {
      return {
        estado: erro.incerto ? 'incerto' : 'erro',
        commentId: undefined,
        mencaoResolvida: undefined,
        http: erro.status,
        erro: erro.message,
      };
    }
    throw erro;
  }

  const commentId = texto(resposta['id']);
  // De graça quando vier; `undefined` quando o `POST` não ecoar nada.
  let resolvida = mencaoEcoada(resposta['comment'], mencoes);

  if (resolvida === undefined && opcoes.conferir === true) {
    // **A conferência é best-effort, e isso não é desleixo.** Neste ponto o
    // comentário JÁ está publicado: deixar a exceção subir faria a borda não
    // registrar a cobrança em `cobrancas` — e tarefa comentada sem linha no
    // registro volta para a fila e é cobrada outra vez, que é exatamente o dano
    // que o teto de uma por tarefa existe para impedir. Falha aqui vira
    // `mencaoResolvida: undefined`, que é "não conferido" — o mesmo valor de
    // quem não pediu conferência nenhuma.
    try {
      const lido = await opcoes.cliente.get<{ comments?: readonly Record<string, unknown>[] }>(
        `/task/${opcoes.taskId}/comment`,
      );
      const nosso = (lido.comments ?? []).find((c) => texto(c['id']) === commentId);
      resolvida = mencaoEcoada(nosso?.['comment'], mencoes);
    } catch {
      resolvida = undefined;
    }
  }

  return {
    estado: 'ok',
    commentId,
    mencaoResolvida: resolvida,
    http: status,
    erro: undefined,
  };
}

/**
 * Cada menção enviada voltou **como bloco de menção**, com o mesmo texto?
 * `undefined` quando não há blocos para olhar — que é "não conferido", não "não
 * resolveu".
 *
 * Aceita as duas formas que a medição viu resolver: `type: 'tag'` (a em uso) e
 * `attributes.advanced` com `type: 'user'` (a outra). O que ela **não** consegue
 * afirmar na `tag` é *qual* pessoa foi marcada: o id não volta do outro lado, e
 * por isso a conferência é por texto. Bloco de menção que volta sem `type` e sem
 * `attributes` é texto comum — é o caso que esta função existe para pegar, porque
 * é assim que a menção morreria em silêncio.
 *
 * A asserção é sobre **todas** as menções: metade resolvendo tem de dar `false`.
 */
export function mencaoEcoada(blocos: unknown, mencoes: readonly string[]): boolean | undefined {
  if (!Array.isArray(blocos) || blocos.length === 0) return undefined;

  const achados = new Set<string>();
  for (const bloco of blocos as readonly Record<string, unknown>[]) {
    const atributos = (bloco['attributes'] ?? {}) as Record<string, unknown>;
    const avancado = (atributos['advanced'] ?? {}) as Record<string, unknown>;
    const ehMencao = bloco['type'] === 'tag' || avancado['type'] === 'user';
    if (!ehMencao) continue;
    const t = texto(bloco['text']);
    if (t !== undefined) achados.add(t);
  }
  return mencoes.every((m) => achados.has(m));
}

const texto = (v: unknown): string | undefined =>
  v === undefined || v === null || String(v) === '' ? undefined : String(v);
