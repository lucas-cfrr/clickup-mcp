/**
 * A guarda da fase 4: **o HTML construído não tem origem externa.**
 *
 * Por que ela lê o artefato e não o fonte: a CSP do iframe das MCP Apps é
 * deny-by-default (armadilha 3), e quem introduz origem externa num app quase
 * nunca escreve a URL à mão — ela entra pelo `vite`, como chunk compartilhado
 * que não foi inlinado, CSS que virou `<link>` ou fonte que virou `@font-face`.
 * Olhar o fonte aprovaria todos esses casos. E o sintoma, quando passa, não é um
 * erro no build: é app que não renderiza na máquina de outra pessoa.
 *
 * Ela também confere a lista de apps **nas duas direções** — tabela `APPS` do
 * servidor × `apps/*.html` × `dist/apps/*.html` — pelo mesmo motivo do
 * `check:copias`: lista errada é pior que lista nenhuma.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APPS, htmlDoApp, uriDoApp } from '../src/mcp/apps.ts';

const RAIZ = new URL('..', import.meta.url);
const FONTES = readdirSync(new URL('apps/', RAIZ))
  .filter((nome) => nome.endsWith('.html'))
  .map((nome) => nome.replace(/\.html$/, ''))
  .sort();

/**
 * `src=`/`href=` cujo valor não é inline. `data:` é embutido e passa; `#`,
 * também. O resto é origem — relativa ou absoluta, e as duas quebram: não há
 * servidor servindo o lado do app, só o texto que o `resources/read` devolveu.
 */
const ATRIBUTO_COM_ORIGEM = /\b(?:src|href)\s*=\s*"(?!data:|#)([^"]*)"/gi;

/**
 * `url(...)` em CSS embutido — fonte e imagem entram por aqui, não por atributo.
 *
 * Minúsculo e sem `i`, de propósito: com `i` ele casaria `new URL(` dentro do
 * JavaScript embutido, e a guarda acusaria o `@modelcontextprotocol/client` de
 * ter origem externa. Foi o primeiro falso positivo desta guarda, e o conserto é
 * este mais o recorte por seção abaixo.
 */
const URL_EM_CSS = /url\(\s*['"]?(?!data:)([^'")]+)['"]?\s*\)/g;

/**
 * As origens externas do HTML construído, olhando **cada seção com a regra dela**.
 *
 * O recorte importa: `<script>` embutido é texto de programa — tem string com
 * `https://` em mensagem de erro e tem `new URL()` — e varrer o arquivo inteiro
 * com uma regex de markup transforma isso em acusação. O que de fato carrega
 * recurso externo é atributo na **marcação** e `url()` no **CSS**.
 */
function origensExternas(html: string): string[] {
  const achados: string[] = [];
  for (const [, valor] of semScript(html).matchAll(ATRIBUTO_COM_ORIGEM)) achados.push(valor ?? '');
  for (const [, valor] of soEstilos(html).matchAll(URL_EM_CSS)) achados.push(valor ?? '');
  return achados;
}

/** A marcação sem o conteúdo dos `<script>` — as tags ficam, para `src=` ainda ser visto. */
function semScript(html: string): string {
  return html.replaceAll(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1</script>');
}

/** Só o conteúdo dos `<style>`. */
function soEstilos(html: string): string {
  return [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1] ?? '').join('\n');
}

describe('os apps da fase 4', () => {
  it('declara os mesmos apps que existem em apps/ — nas duas direções', () => {
    expect(APPS.map((app) => app.nome).sort()).toEqual(FONTES);
  });

  it('não tem app sem fonte nem fonte sem app construído', () => {
    const construidos = readdirSync(new URL('dist/apps/', RAIZ))
      .filter((nome) => nome.endsWith('.html'))
      .map((nome) => nome.replace(/\.html$/, ''))
      .sort();
    expect(construidos).toEqual(FONTES);
  });

  it.each(APPS.map((app) => app.nome))('%s: arquivo único, zero origem externa', (nome) => {
    const html = htmlDoApp(nome);
    expect(origensExternas(html)).toEqual([]);
  });

  it.each(APPS.map((app) => app.nome))('%s: o script e o CSS estão embutidos', (nome) => {
    const html = htmlDoApp(nome);
    // `<script>` sem `src` e `<style>` são o que o `vite-plugin-singlefile`
    // deixa no lugar do `<script src>`/`<link>`; se um deles faltar, o inline
    // não aconteceu — e aí o teste de origem externa acima passaria por acidente,
    // porque não haveria referência nenhuma a inlinar.
    expect(html).toMatch(/<script[^>]*>[^<]/);
    expect(html).toMatch(/<style[^>]*>/);
    // O token do produto tem de sobreviver ao build: é ele que faz a dash seguir
    // o tema do host (§3.2), e um `--cu-*` sumido é CSS que não foi embutido.
    expect(html).toContain('--cu-fundo');
  });

  it('o `resourceUri` da ferramenta casa com o `uri` do recurso registrado', () => {
    for (const app of APPS) expect(uriDoApp(app.nome)).toBe(app.uri);
  });

  it('o fonte do app não faz `fetch` para nada (§3.2)', () => {
    // Não há `ui.domain` em servidor local stdio, então não há origem estável e
    // não há API nossa para chamar: todo dado entra por `ontoolresult` e
    // `callServerTool`. Esta é a regra que mais tenta voltar, porque `fetch` é o
    // reflexo de quem escreve front-end.
    const proibidos = [/\bfetch\s*\(/, /XMLHttpRequest/, /new\s+WebSocket/, /importScripts\s*\(/];
    for (const nome of FONTES) {
      for (const arquivo of fontesDaView(nome)) {
        const texto = readFileSync(arquivo, 'utf8');
        for (const padrao of proibidos) {
          expect(texto, `${arquivo} casou com ${padrao}`).not.toMatch(padrao);
        }
      }
    }
  });

  it('nenhuma view registra `ontoolresult` à mão — a ordem do ▲15 é da ponte', () => {
    // O host manda o `ui/notifications/tool-result` logo depois do handshake, e
    // quem registra o handler DEPOIS do `connect` perde o primeiro dado: a dash
    // nasce vazia, e o sintoma se parece com erro de dado. Em `conectar()` o
    // handler é argumento, então a ordem é impossível de errar — e esta guarda é
    // o que impede uma view de voltar a fazê-lo à mão.
    for (const nome of FONTES) {
      const fonte = readFileSync(new URL(`apps/${nome}.ts`, RAIZ), 'utf8');
      // A forma da violação é a atribuição, e não a palavra: o andaime MOSTRA
      // `ontoolresult` como rótulo na tela, e proibir a palavra proibiria dizer
      // na tela qual dos quatro passos falhou.
      expect(fonte, `${nome}.ts registra ontoolresult à mão`).not.toMatch(/ontoolresult\s*=/);
      expect(fonte, `${nome}.ts não passa pelo conectar() da ponte`).toMatch(/\bconectar\(/);
    }
  });

  it('nenhum app declara `ui.domain` nem abre a CSP', () => {
    const servidor = readFileSync(new URL('src/mcp/apps.ts', RAIZ), 'utf8');
    const semComentario = servidor
      .split('\n')
      .filter((linha) => !linha.trimStart().startsWith('*') && !linha.trimStart().startsWith('//'))
      .join('\n');
    expect(semComentario).not.toMatch(/\bdomain\s*:/);
    expect(semComentario).not.toMatch(/\bcsp\s*:/);
  });
});

/** O `.html`, o `.ts` da view e o que há em `apps/comum/`. */
function fontesDaView(nome: string): string[] {
  const comuns = readdirSync(new URL('apps/comum/', RAIZ)).map(
    (arquivo) => new URL(`apps/comum/${arquivo}`, RAIZ).pathname,
  );
  return [new URL(`apps/${nome}.html`, RAIZ).pathname, new URL(`apps/${nome}.ts`, RAIZ).pathname, ...comuns];
}
