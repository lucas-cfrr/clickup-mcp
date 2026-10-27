#!/usr/bin/env node --experimental-strip-types
/**
 * A guarda do §5.1: **template inválido não chega a ser commitado.**
 *
 * É a mesma validação da ferramenta `validar_template`, rodando no CI sobre
 * `templates/*.yaml` e sobre `selos/selos.yaml`. Mais forte que validar ao
 * aplicar: o erro aparece no PR, não no meio do plano de alguém.
 *
 * A validação é `buildPlan` com `"exemplo"` em cada variável — **menos `dia` e
 * `n`**, de propósito: as duas só existem dentro de tarefa com `repeat`, e deixar
 * de preenchê-las é o que faz uso de `{{dia}}` fora de uma repetição continuar
 * dando erro, em vez de passar com um valor inventado.
 *
 * E a lista de variáveis vem da MESMA `variaveisNecessarias` que a ferramenta
 * usa — era uma segunda função aqui, que considerava só os `{{...}}` escritos e
 * ignorava os declarados em `vars:`. "A mesma validação" tinha de ser verdade.
 */
import { ehErroEsperado } from '../src/core/erros.ts';
import { lerSelos } from '../src/core/selos/arquivo.ts';
import { lerTodosOsTemplates } from '../src/core/template/arquivo.ts';
import { hoje } from '../src/core/template/datas.ts';
import { buildPlan } from '../src/core/template/plano.ts';
import { variaveisNecessarias } from '../src/core/template/vars.ts';
import { resolverAmbiente } from '../src/lib/config.ts';

// A guarda é borda, como o servidor: é ela que resolve o ambiente (▲1) — e é por
// isso que `CLICKUP_MCP_RAIZ` continua apontando a raiz temporária em que o
// teste planta as três violações.
const ambiente = resolverAmbiente();

const problemas: string[] = [];

try {
  const selos = lerSelos(ambiente);
  process.stderr.write(`ok: selos/selos.yaml válido (${Object.keys(selos).length} selos)\n`);
} catch (erro) {
  problemas.push(`selos/selos.yaml: ${ehErroEsperado(erro) ? erro.frase : String(erro)}`);
}

let validados = 0;
try {
  for (const t of lerTodosOsTemplates(ambiente)) {
    const variaveis = variaveisNecessarias(t.template);
    try {
      buildPlan({
        template: t.template,
        variaveis: Object.fromEntries(variaveis.map((v) => [v, 'exemplo'])),
        start: hoje(),
        // Grade vazia: aqui se valida estrutura e data, não cadastro. Com fonte
        // ausente, template com assign_by_team recusaria por falta de selo.
        fonte: { selo: 'exemplo', grade: {} },
      });
      validados += 1;
    } catch (erro) {
      problemas.push(`templates/${t.slug}.yaml: ${ehErroEsperado(erro) ? erro.frase : String(erro)}`);
    }
  }
} catch (erro) {
  problemas.push(ehErroEsperado(erro) ? erro.frase : String(erro));
}

if (problemas.length > 0) {
  process.stderr.write('template ou cadastro inválido:\n  ' + problemas.join('\n  ') + '\n');
  process.exit(1);
}
process.stderr.write(`ok: ${validados} template(s) montam plano com "exemplo" em cada variável\n`);
