/**
 * Erro esperado: vira frase em pt-BR para quem chamou, não stack trace (§7.7 do
 * PROJETO.md). É o porte do `CucliError` do Python, e a razão de existir é a
 * mesma: distinguir "o cadastro está errado" de "o programa quebrou".
 */
export class ErroEsperado extends Error {
  readonly dica: string | undefined;

  constructor(mensagem: string, dica?: string) {
    super(mensagem);
    this.name = 'ErroEsperado';
    this.dica = dica;
  }

  /** A mensagem inteira, com a dica quando houver. */
  get frase(): string {
    return this.dica ? `${this.message}\n${this.dica}` : this.message;
  }
}

/** Erro esperado com a lista completa de problemas, não só o primeiro (§7.6). */
export class ErroDeValidacao extends ErroEsperado {
  readonly problemas: readonly string[];

  constructor(cabecalho: string, problemas: readonly string[], dica?: string) {
    super(`${cabecalho}\n  ${problemas.join('\n  ')}`, dica);
    this.name = 'ErroDeValidacao';
    this.problemas = problemas;
  }
}

export function ehErroEsperado(erro: unknown): erro is ErroEsperado {
  return erro instanceof ErroEsperado;
}
