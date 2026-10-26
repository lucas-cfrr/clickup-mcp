/**
 * O `equipes.csv` de hoje, lido do jeito que o `read_team_csv` do `cucli` lê.
 * Entra **uma vez**, pela importação, e depois sai do caminho (§4.1) — então
 * isto é código de migração, não caminho quente.
 *
 * O parser é à mão, e de propósito: o arquivo é editado no Excel/Sheets, de onde
 * sai BOM, `CRLF` e célula com vírgula entre aspas. Um `split(',')` passaria no
 * arquivo de hoje e erraria no dia em que alguém escrevesse `"Souza, Ana"`.
 */
import { readFileSync } from 'node:fs';
import { ErroEsperado } from '../erros.ts';
import { dividirNomes, normalizar } from './nomes.ts';

export interface LinhaDaTabela {
  /** O nome da função: `Copy`, `Web`, `Design`… */
  readonly linha: string;
  /** Os nomes como estão escritos na célula. Vazia não atribui ninguém. */
  readonly pessoas: readonly string[];
}

export interface TabelaDeEquipes {
  /** A coluna das funções (`Tarefas` no arquivo de hoje). */
  readonly chave: string;
  /** Uma entrada por coluna de equipe, na ordem do arquivo. */
  readonly equipes: ReadonlyMap<string, readonly LinhaDaTabela[]>;
}

/** Parser RFC-4180 suficiente: aspas, aspas escapadas, `CRLF` e BOM. */
export function parsearCsv(texto: string): string[][] {
  const limpo = texto.replace(/^﻿/, '');
  const linhas: string[][] = [];
  let campo = '';
  let linha: string[] = [];
  let emAspas = false;

  for (let i = 0; i < limpo.length; i += 1) {
    const c = limpo[i] as string;
    if (emAspas) {
      if (c === '"') {
        if (limpo[i + 1] === '"') {
          campo += '"';
          i += 1;
        } else emAspas = false;
      } else campo += c;
      continue;
    }
    if (c === '"') emAspas = true;
    else if (c === ',') {
      linha.push(campo);
      campo = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && limpo[i + 1] === '\n') i += 1;
      linha.push(campo);
      linhas.push(linha);
      campo = '';
      linha = [];
    } else campo += c;
  }
  if (campo !== '' || linha.length > 0) {
    linha.push(campo);
    linhas.push(linha);
  }
  return linhas.filter((l) => l.some((c) => c.trim() !== ''));
}

export function lerTabelaDeEquipes(caminho: string, colunaChave?: string): TabelaDeEquipes {
  let texto: string;
  try {
    texto = readFileSync(caminho, 'utf8');
  } catch {
    throw new ErroEsperado(
      `tabela de equipes não encontrada: ${caminho}`,
      'É o `equipes.csv` do clickup-cli — a planilha de tarefas × selos que vira a grade.',
    );
  }

  const linhas = parsearCsv(texto);
  const colunas = (linhas[0] ?? []).map((c) => c.trim());
  if (colunas.length < 2) {
    throw new ErroEsperado(
      `${caminho} não parece a tabela de equipes: a primeira linha tem ${colunas.length} coluna(s).`,
      'Esperado: a coluna das funções e uma coluna por selo.',
    );
  }

  const chave = acharColuna(colunas, colunaChave ?? (colunas[0] as string), caminho);
  const equipes = new Map<string, LinhaDaTabela[]>();
  for (const coluna of colunas) if (coluna !== chave) equipes.set(coluna, []);

  const indiceDaChave = colunas.indexOf(chave);
  for (const bruta of linhas.slice(1)) {
    const funcao = (bruta[indiceDaChave] ?? '').trim();
    // Linha sem função é linha de sobra da planilha, não erro.
    if (!funcao) continue;
    for (const [coluna, acumulado] of equipes) {
      const celula = (bruta[colunas.indexOf(coluna)] ?? '').trim();
      acumulado.push({ linha: funcao, pessoas: celula ? dividirNomes(celula) : [] });
    }
  }

  return { chave, equipes };
}

function acharColuna(colunas: readonly string[], procurada: string, caminho: string): string {
  const achada = colunas.find((c) => normalizar(c) === normalizar(procurada));
  if (achada === undefined) {
    throw new ErroEsperado(
      `coluna '${procurada}' não existe em ${caminho}.`,
      `As colunas são: ${colunas.join(', ')}`,
    );
  }
  return achada;
}
