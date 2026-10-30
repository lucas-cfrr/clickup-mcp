-- clickup-mcp — schema do arquivo local (~/.local/share/clickup-mcp/dados.db).
--
-- O que mora aqui é SÓ o que é local e mutável: registro de execução, cache de
-- membros e o estado do balde de requisições. O CADASTRO NÃO MORA AQUI — a grade
-- de selos e os templates são YAML em git (§4.1 e §5.1 do PROJETO.md).
--
-- Regras de forma, todas herdadas do `parking` e cada uma por um motivo:
--   * STRICT em toda tabela: sem isso, uma coluna INTEGER aceita 'banana'.
--   * Data e hora em TEXT ISO-8601, validadas por CHECK ... GLOB.
--   * Booleano em INTEGER com CHECK (x IN (0,1)).
--   * Toda validação produz 0 ou 1: CHECK **passa** quando a expressão dá NULL,
--     então coluna anulável precisa de `x IS NULL OR <validação>`.
--   * Não há DELETE: as tabelas de registro são append-only por gatilho.
--
-- Pragmas são aplicados na abertura, não aqui (foreign_keys não persiste no arquivo).

-- ---------------------------------------------------------------------------
-- Registro de execução (§6). Append-only. É o que serve retomada,
-- idempotência e procedência — não é prestação de contas entre pessoas,
-- porque num MCP local quem roda o processo é sempre a mesma pessoa.
-- ---------------------------------------------------------------------------

-- Uma linha por planejar/aplicar.
CREATE TABLE IF NOT EXISTS execucoes (
  id            INTEGER PRIMARY KEY,
  template      TEXT    NOT NULL,                       -- o slug, ou o sentinela '(avulso)' (fase 4c)
  template_sha  TEXT    NOT NULL,                      -- sha256 do YAML no instante: procedência real
  -- A espec de uma execução AVULSA, em JSON canônico (fase 4c). NULL em toda
  -- execução de template: ali a procedência é o par (template, template_sha), e
  -- o plano é remontado a partir do arquivo. Numa execução sem arquivo não há o
  -- que reler, então a espec inteira fica aqui — é ela que a retomada remonta.
  espec         TEXT,
  selo          TEXT    NOT NULL,
  vars          TEXT    NOT NULL,                       -- json: valor E origem de cada variável (§5.2)
  plan_hash     TEXT    NOT NULL,
  destino       TEXT    NOT NULL,                       -- space/folder resolvido
  dry_run       INTEGER NOT NULL CHECK (dry_run IN (0, 1)),
  token_fp      TEXT    NOT NULL,                       -- impressão digital, NUNCA o token (§2.3)
  host          TEXT,                                   -- 'claude-desktop' | 'claude-code' | outro
  so_usuario    TEXT,
  status        TEXT    NOT NULL
                        CHECK (status IN ('planejada', 'aplicando', 'concluida', 'parcial', 'falhou')),
  requisicoes   INTEGER NOT NULL DEFAULT 0 CHECK (requisicoes >= 0),
  criada_em     TEXT    NOT NULL
                        CHECK (criada_em GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*'),
  terminada_em  TEXT    CHECK (terminada_em IS NULL
                               OR terminada_em GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*')
) STRICT;

CREATE INDEX IF NOT EXISTS execucoes_status_idx ON execucoes (status, criada_em);
CREATE INDEX IF NOT EXISTS execucoes_plan_hash_idx ON execucoes (plan_hash);

-- Uma linha por chamada de ESCRITA ao ClickUp. É o que torna retomada e limpeza possíveis.
CREATE TABLE IF NOT EXISTS execucao_itens (
  id           INTEGER PRIMARY KEY,
  execucao_id  INTEGER NOT NULL REFERENCES execucoes (id),
  seq          INTEGER NOT NULL CHECK (seq >= 0),
  node_id      TEXT    NOT NULL,                        -- 'list/task[12]/sub[2]': a chave da retomada
  verbo        TEXT    NOT NULL CHECK (verbo IN ('POST', 'PUT', 'DELETE')),
  caminho      TEXT    NOT NULL,
  corpo_resumo TEXT,
  http         INTEGER CHECK (http IS NULL OR (http >= 100 AND http < 600)),
  clickup_id   TEXT,                                    -- o id devolvido: chave de junção de §11
  duracao_ms   INTEGER CHECK (duracao_ms IS NULL OR duracao_ms >= 0),
  erro         TEXT,
  estado       TEXT    NOT NULL CHECK (estado IN ('ok', 'erro', 'incerto')),   -- §8.8
  at           TEXT    NOT NULL CHECK (at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*')
) STRICT;

-- A retomada procura por (execucao_id, node_id): é a consulta do caminho quente.
CREATE UNIQUE INDEX IF NOT EXISTS execucao_itens_no_idx ON execucao_itens (execucao_id, node_id, seq);
CREATE INDEX IF NOT EXISTS execucao_itens_clickup_idx ON execucao_itens (clickup_id)
  WHERE clickup_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Fase 4d: uma linha por COBRANÇA tentada. É o que faz o teto de "uma cobrança
-- por tarefa, e nunca mais" existir — e o teto é a decisão central da fase: uma
-- tarefa continua atrasada depois de cobrada, e a ferramenta não insiste.
--
-- `execucoes` não serve, e esse é o ponto: ela exige template, template_sha,
-- selo, vars, plan_hash e destino TODOS NOT NULL, e uma cobrança não tem
-- template nenhum. Preencher com sentinela mentiria justamente na coluna de
-- procedência, que é a razão de `template_sha` existir.
--
-- Tabela nova alcança banco que já existe pelo `CREATE TABLE IF NOT EXISTS`, na
-- abertura — por isso ela NÃO pede arquivo em `schema/alteracoes/`. O que não
-- alcança é coluna nova em tabela que já existe, e gatilho que muda.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS cobrancas (
  id               INTEGER PRIMARY KEY,
  task_id          TEXT    NOT NULL,
  space_id         TEXT    NOT NULL,
  selo             TEXT    NOT NULL,                   -- o slug, ou 'space:<id>' fora do cadastro
  pessoas          TEXT    NOT NULL,                   -- json: os ids mencionados
  venceu_em        TEXT    NOT NULL
                           CHECK (venceu_em GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  dias_vencida     INTEGER NOT NULL CHECK (dias_vencida >= 0),
  comment_id       TEXT,
  http             INTEGER CHECK (http IS NULL OR (http >= 100 AND http < 600)),
  estado           TEXT    NOT NULL CHECK (estado IN ('ok', 'erro', 'incerto')),   -- §8.8
  -- A menção mora num campo NÃO documentado do ClickUp (issue #23). NULL é
  -- "não conferido", e é diferente de 0 — que é a menção tendo virado texto.
  mencao_resolvida INTEGER CHECK (mencao_resolvida IS NULL OR mencao_resolvida IN (0, 1)),
  erro             TEXT,
  token_fp         TEXT    NOT NULL,                   -- impressão digital, NUNCA o token (§2.3)
  at               TEXT    NOT NULL
                           CHECK (at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*')
) STRICT;

-- A consulta do teto, e com teto 1 ela é um EXISTS.
CREATE INDEX IF NOT EXISTS cobrancas_task_idx ON cobrancas (task_id);

-- Uma linha por invocação de ferramenta. Barato, e é o histórico de uso.
CREATE TABLE IF NOT EXISTS chamadas (
  id         INTEGER PRIMARY KEY,
  at         TEXT    NOT NULL CHECK (at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*'),
  ferramenta TEXT    NOT NULL,
  duracao_ms INTEGER NOT NULL CHECK (duracao_ms >= 0),
  ok         INTEGER NOT NULL CHECK (ok IN (0, 1)),
  erro       TEXT
) STRICT;

CREATE INDEX IF NOT EXISTS chamadas_at_idx ON chamadas (at);

-- ---------------------------------------------------------------------------
-- Append-only por gatilho escrito à mão. Não é imutabilidade por papel (um
-- DROP TRIGGER desfaz), mas impede reescrever o registro POR ACIDENTE, que é
-- o que de fato acontece.
-- ---------------------------------------------------------------------------

CREATE TRIGGER IF NOT EXISTS execucao_itens_sem_update
BEFORE UPDATE ON execucao_itens
BEGIN SELECT RAISE(ABORT, 'execucao_itens é append-only: UPDATE não é permitido'); END;

CREATE TRIGGER IF NOT EXISTS execucao_itens_sem_delete
BEFORE DELETE ON execucao_itens
BEGIN SELECT RAISE(ABORT, 'execucao_itens é append-only: DELETE não é permitido'); END;

CREATE TRIGGER IF NOT EXISTS execucoes_sem_delete
BEFORE DELETE ON execucoes
BEGIN SELECT RAISE(ABORT, 'execucoes é append-only: DELETE não é permitido'); END;

-- `execucoes` é a única que aceita UPDATE, e só nas três colunas que mudam de
-- estado ao longo da própria execução. Qualquer outra coluna reescrita é erro:
-- template, selo, vars, plan_hash, destino e token_fp são o que a procedência
-- afirma, e reescrevê-los é apagar o que aconteceu.
CREATE TRIGGER IF NOT EXISTS execucoes_update_restrito
BEFORE UPDATE ON execucoes
WHEN OLD.template     IS NOT NEW.template
  OR OLD.template_sha IS NOT NEW.template_sha
  OR OLD.espec        IS NOT NEW.espec
  OR OLD.selo         IS NOT NEW.selo
  OR OLD.vars         IS NOT NEW.vars
  OR OLD.plan_hash    IS NOT NEW.plan_hash
  OR OLD.destino      IS NOT NEW.destino
  OR OLD.dry_run      IS NOT NEW.dry_run
  OR OLD.token_fp     IS NOT NEW.token_fp
  OR OLD.criada_em    IS NOT NEW.criada_em
BEGIN
  SELECT RAISE(ABORT,
    'execucoes: só status, requisicoes e terminada_em podem ser atualizados');
END;

-- Append-only como as outras tabelas de registro, e aqui o DELETE é o mais
-- perigoso dos dois: apagar uma linha devolve a tarefa à fila de cobrança, e a
-- pessoa recebe a mesma pergunta outra vez. Não há `descobrar` — comentário
-- publicado não volta.
CREATE TRIGGER IF NOT EXISTS cobrancas_sem_update
BEFORE UPDATE ON cobrancas
BEGIN SELECT RAISE(ABORT, 'cobrancas é append-only: UPDATE não é permitido'); END;

CREATE TRIGGER IF NOT EXISTS cobrancas_sem_delete
BEFORE DELETE ON cobrancas
BEGIN SELECT RAISE(ABORT, 'cobrancas é append-only: DELETE não é permitido'); END;

CREATE TRIGGER IF NOT EXISTS chamadas_sem_update
BEFORE UPDATE ON chamadas
BEGIN SELECT RAISE(ABORT, 'chamadas é append-only: UPDATE não é permitido'); END;

-- ---------------------------------------------------------------------------
-- Quais alterações de `schema/alteracoes/` já rodaram neste arquivo. Mora AQUI,
-- e não num `CREATE TABLE` inline no `src/lib/db.ts`, porque schema com duas
-- fontes é schema que diverge — e porque ela precisa do gatilho abaixo: um
-- `DELETE` aqui faz toda alteração rodar de novo, e o `ALTER TABLE` da segunda
-- vez falha num banco que já a tem.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS alteracoes_aplicadas (
  nome TEXT PRIMARY KEY,                               -- AAAA-MM-DD-descricao.sql
  at   TEXT NOT NULL CHECK (at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*')
) STRICT;

CREATE TRIGGER IF NOT EXISTS alteracoes_aplicadas_sem_delete
BEFORE DELETE ON alteracoes_aplicadas
BEGIN SELECT RAISE(ABORT, 'alteracoes_aplicadas é append-only: DELETE não é permitido'); END;

CREATE TRIGGER IF NOT EXISTS alteracoes_aplicadas_sem_update
BEFORE UPDATE ON alteracoes_aplicadas
BEGIN SELECT RAISE(ABORT, 'alteracoes_aplicadas é append-only: UPDATE não é permitido'); END;

-- EXCEÇÃO ÚNICA E DECLARADA ao "não há DELETE" (§6, §9.3): `chamadas` tem
-- retenção de 90 dias, aplicada pela ferramenta `manutencao`. O motivo é que
-- `chamadas` é histórico de uso, não procedência — ela não participa de
-- retomada nem de junção, e cresce uma linha por invocação de ferramenta.
-- Por isso NÃO existe `chamadas_sem_delete`. É a única tabela sem ele.

-- ---------------------------------------------------------------------------
-- Cache: a única tabela de "cadastro" que fica no SQLite, porque é cache (§4.3).
-- Quem sai do workspace NÃO é apagado — ganha `missing_since`, que é o que
-- permite dizer "o id 123456 era Kevin, visto por último em 02/10".
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS clickup_members (
  clickup_user_id INTEGER PRIMARY KEY,
  username        TEXT    NOT NULL,
  email           TEXT,
  team_id         TEXT    NOT NULL,
  seen_at         TEXT    NOT NULL
                          CHECK (seen_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*'),
  missing_since   TEXT    CHECK (missing_since IS NULL
                                 OR missing_since GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*')
) STRICT;

CREATE INDEX IF NOT EXISTS clickup_members_team_idx ON clickup_members (team_id);

-- ---------------------------------------------------------------------------
-- Estado do balde de requisições (§8.7), persistido porque o processo morre e
-- renasce e o minuto não: um balde que nasce cheio depois de uma execução que
-- gastou 90 requisições no minuto anterior estoura o teto do ClickUp.
-- Uma linha por impressão digital de token.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS balde (
  token_fp      TEXT PRIMARY KEY,
  fichas        REAL NOT NULL CHECK (fichas >= 0),
  atualizado_em TEXT NOT NULL
                     CHECK (atualizado_em GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*'),
  -- O que o servidor disse por último: autoridade acima da nossa contagem (§8.7).
  remaining     INTEGER CHECK (remaining IS NULL OR remaining >= 0),
  reset_em      TEXT    CHECK (reset_em IS NULL
                               OR reset_em GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*')
) STRICT;

-- ---------------------------------------------------------------------------
-- Trava de execução (§8.6): uma execução ativa por token. Precisa de tabela, e
-- não de variável em memória, porque duas janelas do host (ou o Desktop e o
-- Claude Code juntos) são DOIS PROCESSOS com o mesmo token e o mesmo arquivo.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS trava_execucao (
  token_fp    TEXT PRIMARY KEY,
  execucao_id INTEGER NOT NULL REFERENCES execucoes (id),
  pid         INTEGER NOT NULL,
  desde       TEXT    NOT NULL CHECK (desde GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*')
) STRICT;
