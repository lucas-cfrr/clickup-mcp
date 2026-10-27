/*
 * O andaime: a view de diagnóstico da tarefa 4.1.
 *
 * O que ela mede, em ordem, é a mecânica obrigatória do §3.2:
 *
 *   handshake fechou  →  o host apareceu com nome e versão
 *   ontoolresult      →  o dado da chamada que abriu a dash chegou
 *   callServerTool    →  a volta funciona (e aqui sem gastar ficha do ClickUp:
 *                        `meu_acesso` lê configuração local, não a API)
 *   altura            →  o que o `autoResize` reportou ao host
 *
 * Quando a 4.2 falhar, é isto que diz em qual dos quatro passos foi.
 */
import type { App } from '@modelcontextprotocol/ext-apps';
import './comum/tokens.css';
import { conectar, elemento, estruturado, mostrarErro, texto } from './comum/ponte.ts';

interface Diagnostico {
  readonly host: string;
  readonly extensao_de_ui: boolean;
  readonly mime: string;
  readonly apps: readonly { readonly nome: string; readonly uri: string; readonly bytes: number }[];
}

/** O `#raiz` do HTML. Falta dele é erro de programação, não de dado: o HTML é nosso. */
function raizDaTela(): HTMLElement {
  const no = document.getElementById('raiz');
  if (no === null) throw new Error('o HTML do andaime perdeu o #raiz');
  return no;
}

const raiz = raizDaTela();

let app: App | undefined;
let ultimo: Diagnostico | undefined;

/** O dado da primeira chamada chega por notificação; o do botão, por `callServerTool`. */
function desenhar(estado: { readonly recebido: boolean; readonly textoCru: string }): void {
  const quadro = elemento('div');
  quadro.append(elemento('h1', { texto: 'Andaime' }));

  const hostInfo = app?.getHostVersion();
  const linhas: readonly (readonly [string, string])[] = [
    ['handshake', hostInfo === undefined ? 'não fechou' : `${hostInfo.name} ${hostInfo.version}`],
    ['ontoolresult', estado.recebido ? 'chegou' : 'ainda não chegou'],
    ['host declara a extensão', ultimo === undefined ? '—' : ultimo.extensao_de_ui ? 'sim' : 'não'],
    ['mime do recurso', ultimo?.mime ?? '—'],
    ['altura do corpo', `${document.body.scrollHeight} px`],
  ];

  const tabela = elemento('table');
  for (const [chave, valor] of linhas) {
    const tr = elemento('tr');
    tr.append(elemento('th', { texto: chave }), elemento('td', { texto: valor }));
    tabela.append(tr);
  }
  quadro.append(tabela);

  if (ultimo !== undefined) {
    const lista = elemento('div', { classe: 'cu-cartao' });
    lista.append(elemento('div', { classe: 'cu-fraco', texto: 'Apps registrados neste servidor' }));
    for (const registrado of ultimo.apps) {
      lista.append(
        elemento('div', {
          classe: 'cu-mono',
          texto: `${registrado.nome} → ${registrado.uri} (${registrado.bytes} bytes)`,
        }),
      );
    }
    quadro.append(lista);
  }

  const botao = elemento('button', { classe: 'cu-botao', texto: 'Reler pelo callServerTool' });
  botao.addEventListener('click', () => {
    void reler(botao as HTMLButtonElement);
  });
  quadro.append(botao);

  if (estado.textoCru !== '') {
    quadro.append(elemento('div', { classe: 'cu-mono cu-fraco', texto: estado.textoCru }));
  }

  raiz.replaceChildren(quadro);
}

async function reler(botao: HTMLButtonElement): Promise<void> {
  if (app === undefined) return;
  botao.disabled = true;
  try {
    const resultado = await app.callServerTool({ name: 'diagnostico_de_app', arguments: {} });
    ultimo = estruturado<Diagnostico>(resultado);
    desenhar({ recebido: true, textoCru: texto(resultado) });
  } catch (erro) {
    mostrarErro(raiz, erro);
  }
}

try {
  app = await conectar({
    nome: 'andaime',
    aoReceberResultado: (resultado) => {
      ultimo = estruturado<Diagnostico>(resultado);
      desenhar({ recebido: true, textoCru: texto(resultado) });
    },
  });
  desenhar({ recebido: false, textoCru: '' });
} catch (erro) {
  mostrarErro(raiz, erro);
}
