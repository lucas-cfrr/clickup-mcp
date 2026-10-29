import { describe, expect, it } from 'vitest';
import { ambienteDeTeste } from './ajuda.ts';
import { ErroDeValidacao, ErroEsperado } from '../src/core/erros.ts';
import { planHash } from '../src/core/plano/hash.ts';
import { montarPlano } from '../src/core/plano/montar.ts';
import type { ArquivoDeSelos } from '../src/core/selos/schema.ts';
import { paraIso } from '../src/core/template/datas.ts';
import { parsearTemplate } from '../src/core/template/parse.ts';
import { resolverVariaveis, variaveisNecessarias } from '../src/core/template/vars.ts';

/** O ambiente da suíte: a raiz deste repo, resolvida uma vez (▲1). */
const AMB = ambienteDeTeste();
import {
  lerTemplateCompleto,
  listarTemplates,
  planejar,
  textoDePlanejar,
  textoDeValidar,
  validarTemplate,
} from '../src/mcp/tools/templates.ts';

const SELOS: ArquivoDeSelos = {
  logos: { nome: 'Logos', vars: { canal: '@logos' }, grade: { Copy: [] } },
  psicologia: { nome: 'Psicologia', grade: { Copy: [] } },
};

const comVars = (corpo: string) => parsearTemplate(`list:\n  name: "{{canal}}"\n${corpo}`, 'x');

describe('precedência de variáveis (2.4)', () => {
  const template = comVars(
    [
      'vars:',
      '  selo: {type: selo, required: true}',
      '  canal: {type: string, from_selo: true}',
      'por_selo:',
      '  logos: {canal: do-por-selo}',
    ].join('\n'),
  );

  it('1 — o argumento da chamada vence tudo', () => {
    const r = resolverVariaveis({ template, argumentos: { selo: 'logos', canal: '@mao' }, selos: SELOS });
    expect(r.valores['canal']).toEqual({ valor: '@mao', origem: 'argumento' });
  });

  it('2 — por_selo vence as vars do selo e o default', () => {
    const r = resolverVariaveis({ template, argumentos: { selo: 'logos' }, selos: SELOS });
    expect(r.valores['canal']).toEqual({ valor: 'do-por-selo', origem: 'template:por_selo' });
  });

  it('3 — as vars do selo vencem o default', () => {
    const semPorSelo = comVars('vars:\n  selo: {type: selo}\n  canal: {type: string, default: "@barca"}\n');
    const r = resolverVariaveis({ template: semPorSelo, argumentos: { selo: 'logos' }, selos: SELOS });
    expect(r.valores['canal']).toEqual({ valor: '@logos', origem: 'selo:logos' });
  });

  it('4 — o default do template é a última camada com valor', () => {
    const t = comVars('vars:\n  selo: {type: selo}\n  canal: {type: string, default: "@barca"}\n');
    const r = resolverVariaveis({ template: t, argumentos: { selo: 'psicologia' }, selos: SELOS });
    expect(r.valores['canal']).toEqual({ valor: '@barca', origem: 'template:default' });
  });

  it('5 — nada em nenhuma camada é ERRO, nunca string vazia', () => {
    const erro = pegarErro(() =>
      resolverVariaveis({ template, argumentos: { selo: 'psicologia' }, selos: SELOS }),
    ) as ErroDeValidacao;

    expect(erro).toBeInstanceOf(ErroDeValidacao);
    // `from_selo: true` ganha a frase que diz ONDE o valor deveria estar.
    expect(erro.problemas[0]).toContain('declarada com from_selo');
    expect(erro.problemas[0]).toContain("selo 'psicologia'");
  });

  it('a falha é agregada: todas as variáveis faltando de uma vez', () => {
    const t = comVars('vars:\n  a: {type: string, required: true}\n  b: {type: string, required: true}\n');
    const erro = pegarErro(() =>
      resolverVariaveis({ template: t, argumentos: {}, selos: SELOS }),
    ) as ErroDeValidacao;
    // Três, não duas: `canal` é usada em `list.name` sem ser declarada, e
    // variável usada conta tanto quanto variável declarada.
    expect(erro.problemas).toHaveLength(3);
    expect(erro.problemas.filter((p) => p.includes('required: true'))).toHaveLength(2);
  });

  it('o selo é achado por slug OU por nome, e {{selo}} vira o NOME do cadastro', () => {
    for (const pedido of ['logos', 'LOGOS', 'Logos']) {
      const r = resolverVariaveis({ template, argumentos: { selo: pedido, canal: 'x' }, selos: SELOS });
      expect(r.selo).toEqual({ slug: 'logos', nome: 'Logos' });
      // É o que faz planejar(selo: 'logos') produzir a mesma lista que 'Logos'.
      expect(r.valores['selo']?.valor).toBe('Logos');
    }
  });

  it('selo que não existe lista os cadastrados, por slug e por nome', () => {
    const erro = pegarErro(() =>
      resolverVariaveis({ template, argumentos: { selo: 'marte' }, selos: SELOS }),
    );
    expect((erro as ErroEsperado).frase).toContain('logos, psicologia');
    expect((erro as ErroEsperado).frase).toContain('Logos, Psicologia');
  });

  it('`selos:` no template limita quais ele aceita', () => {
    const t = comVars('vars:\n  selo: {type: selo}\n  canal: {type: string, default: x}\nselos: [logos]\n');
    expect(() =>
      resolverVariaveis({ template: t, argumentos: { selo: 'logos' }, selos: SELOS }),
    ).not.toThrow();
    const erro = pegarErro(() =>
      resolverVariaveis({ template: t, argumentos: { selo: 'psicologia' }, selos: SELOS }),
    );
    expect(erro.message).toContain("não aceita o selo 'psicologia'");
  });

  it('`type: date` com default `today` vira a data de hoje, não a palavra', () => {
    const t = comVars(
      'vars:\n  selo: {type: selo}\n  canal: {type: string, default: x}\n  quando: {type: date, default: today}\n',
    );
    const r = resolverVariaveis({ template: t, argumentos: { selo: 'logos' }, selos: SELOS });
    expect(r.valores['quando']?.valor).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('`type: date` com valor inválido diz o formato', () => {
    const t = comVars(
      'vars:\n  selo: {type: selo}\n  canal: {type: string, default: x}\n  quando: {type: date}\n',
    );
    const erro = pegarErro(() =>
      resolverVariaveis({ template: t, argumentos: { selo: 'logos', quando: '01/11/2026' }, selos: SELOS }),
    );
    expect(erro.message).toContain('AAAA-MM-DD');
  });

  it('variável usada em {{...}} e não declarada também é resolvida', () => {
    const t = parsearTemplate('list:\n  name: "Sprint {{numero}}"\n', 'x');
    expect(variaveisNecessarias(t)).toEqual(['numero']);
    const r = resolverVariaveis({ template: t, argumentos: { numero: 12 }, selos: SELOS });
    expect(r.valores['numero']).toEqual({ valor: '12', origem: 'argumento' });
    expect(r.selo).toBeUndefined();
  });
});

describe('as ferramentas de template (2.7)', () => {
  it('listar_templates mostra lista, contagem e variáveis', () => {
    const s = listarTemplates(AMB);
    expect(s.templates.map((t) => t.template)).toEqual([
      'box-do-mes',
      'conteudo-do-mes',
      'posts-instagram',
      'sprint',
      'videos-youtube',
    ]);
    expect(s.templates.find((t) => t.template === 'sprint')).toMatchObject({
      variaveis: ['numero'],
      por_selo: false,
    });
    expect(s.templates.find((t) => t.template === 'posts-instagram')?.por_selo).toBe(true);
  });

  it('ler_template devolve o YAML COM o comentário de uso', () => {
    const s = lerTemplateCompleto(AMB, 'videos-youtube');
    expect(s.texto).toContain('# Uso: cucli list create videos-youtube');
    expect(s.sha).toMatch(/^[0-9a-f]{64}$/);
    expect(s.variaveis).toEqual(['selo']);
  });

  it('validar_template aprova os cinco de hoje', () => {
    const s = validarTemplate(AMB);
    expect(s.invalidos).toEqual([]);
    expect(s.validos).toHaveLength(5);
    expect(textoDeValidar(s)).toContain('5 template(s) válido(s)');
  });

  it('validar_template de um só', () => {
    expect(validarTemplate(AMB, 'sprint').validos).toEqual([{ template: 'sprint', variaveis: ['numero'] }]);
  });

  it('planejar conta o plano inteiro e respeita o limite do texto', () => {
    const s = planejar({
      ambiente: AMB,
      template: 'posts-instagram',
      selo: 'logos',
      start: '2026-11-01',
      limite: 3,
    });

    expect(s.tarefas_mae).toBe(30);
    expect(s.total_de_tarefas).toBe(120);
    expect(s.subtarefas).toBe(90);
    expect(s.campos).toBe(2); // Link de Entrega e Formato
    expect(s.statuses).toBe(7); // aberto → postado
    expect(s.mostrando).toBe(3);

    const texto = textoDePlanejar(s);
    expect(texto).toContain('mostrando 3 de 30');
    expect(texto).toContain('e 27 outra(s)');
  });

  /**
   * A guarda da unificação: `planejar` e `aplicar` montam o plano pela MESMA
   * função. Se um dia voltarem a ser dois caminhos, o `plan_hash` do planejar
   * deixa de ser o que o aplicar recalcula — e o sintoma é todo `aplicar`
   * recusando com "o plan_hash não corresponde", acusando o template, a grade ou
   * o token em vez da divergência de código.
   */
  it('o plan_hash do planejar é o que o aplicar recalcula, nos cinco templates', () => {
    const FP = 'pk_…abc123def456';
    const casos = [
      { template: 'sprint', vars: { numero: 12 } },
      { template: 'box-do-mes', selo: 'logos' },
      { template: 'conteudo-do-mes', selo: 'logos' },
      { template: 'posts-instagram', selo: 'logos' },
      { template: 'videos-youtube', selo: 'logos' },
    ] as const;

    for (const caso of casos) {
      const doPlanejar = planejar({ ambiente: AMB, ...caso, start: '2026-11-01', tokenFp: FP }).plan_hash;
      const doAplicar = planHash(montarPlano({ ambiente: AMB, ...caso, start: '2026-11-01' }).plano, FP);
      expect(doPlanejar, caso.template).toBe(doAplicar);
    }
  });

  /**
   * **`{{today}}` tem de ser remontável**, e por isso ele entra em vez de sair do
   * relógio.
   *
   * O defeito que isto fecha: o `buildPlan` lia `today` do processo, e quem
   * escreve grava na procedência as variáveis para a retomada remontar o MESMO
   * plano. Um template com `{{today}}` no nome remontava com a data de amanhã, o
   * `plan_hash` divergia, e `retomar_execucao` recusava **para sempre** com "o
   * template, a grade do selo ou as variáveis mudaram" — acusando um template
   * que ninguém tocou. O `start` já tinha esse conserto; o `today` era a metade
   * que faltava.
   */
  it('o `today` do plano é o que entra, não o relógio — é o que a retomada remonta', () => {
    const espec = parsearTemplate('list:\n  name: "Fechamento {{today}}"\n', 'x');
    const comum = { ambiente: AMB, espec, start: '2026-11-01' } as const;

    const ontem = montarPlano({ ...comum, hoje: '2026-11-01' });
    const amanha = montarPlano({ ...comum, hoje: '2026-11-03' });
    expect(ontem.plano.list['name']).toBe('Fechamento 2026-11-01');
    expect(amanha.plano.list['name']).toBe('Fechamento 2026-11-03');

    // Remontar com o dia GRAVADO dá o mesmo plano, em qualquer dia de hoje — é
    // esta igualdade que o `plan_hash` da retomada confere.
    const FP = 'pk_…abc123def456';
    expect(planHash(montarPlano({ ...comum, hoje: '2026-11-01' }).plano, FP)).toBe(planHash(ontem.plano, FP));

    // E sem `hoje` o default continua sendo o relógio: o `planejar` não precisa
    // dizer nada, e `montarPlano` devolve o dia que usou para quem grava.
    const doRelogio = montarPlano(comum);
    expect(paraIso(doRelogio.hoje)).toBe(doRelogio.plano.list['name']?.toString().split(' ')[1]);
  });

  it('planejar mostra a ORIGEM de cada variável (§5.2)', () => {
    const s = planejar({ ambiente: AMB, template: 'videos-youtube', selo: 'Logos', start: '2026-11-01' });
    expect(s.variaveis['selo']).toEqual({ valor: 'Logos', origem: 'argumento' });
    expect(textoDePlanejar(s)).toContain('(argumento)');
  });

  it('planejar diz qual linha casou com qual tarefa — a mitigação do "contém"', () => {
    const s = planejar({
      ambiente: AMB,
      template: 'videos-youtube',
      selo: 'logos',
      start: '2026-11-01',
      limite: 1,
    });

    expect(s.linhas_que_casaram).toEqual({ Roteiro: 4, Copy: 4, Edicao: 4, Postagem: 4 });
    const texto = textoDePlanejar(s);
    // A linha `Edicao` (sem cedilha) casa com a tarefa `Edição`: o casamento
    // ignora acento, e é visível no plano em vez de só no resultado.
    expect(texto).toContain('Edição — vence 29/10 · linha Edicao → Artur Bruno');
    expect(texto).toContain('linha Roteiro → Beatriz Lopes');
  });

  it('o CUSTO é a primeira linha do texto (§8.2)', () => {
    // Era "o custo entra na 3a.4" até a 3a.4 existir. Agora é o número com que
    // se decide aplicar um selo agora e os outros quatro depois.
    const texto = textoDePlanejar(planejar({ ambiente: AMB, template: 'sprint', vars: { numero: 12 } }));
    expect(texto.split('\n')[0]).toMatch(/^Custo: 8 requisições, ~\d+s a 85\/min\.$/);
  });

  it('planejar sem a variável obrigatória recusa, dizendo a precedência', () => {
    const erro = pegarErro(() => planejar({ ambiente: AMB, template: 'sprint' }));
    expect(erro).toBeInstanceOf(ErroDeValidacao);
    expect((erro as ErroDeValidacao).frase).toContain('precedência');
  });

  it('planejar com selo inexistente recusa listando os cadastrados', () => {
    const erro = pegarErro(() => planejar({ ambiente: AMB, template: 'videos-youtube', selo: 'marte' }));
    expect((erro as ErroEsperado).frase).toContain('realpolitik, logos, timeless, psicologia, teste');
  });

  it('planejar do sprint não precisa de selo, e não atribui ninguém', () => {
    const s = planejar({ ambiente: AMB, template: 'sprint', vars: { numero: 12 }, start: '2026-11-01' });
    expect(s.selo).toBeUndefined();
    expect(s.linhas_que_casaram).toEqual({});
    expect(s.avisos).toEqual([]);
  });
});

function pegarErro(f: () => unknown): Error {
  try {
    f();
  } catch (e) {
    return e as Error;
  }
  throw new Error('esperava um erro, e não houve nenhum');
}
