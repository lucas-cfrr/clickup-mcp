-- A PRIMEIRA alteração de schema deste repo (fase 4c, issue #17).
--
-- O `schema.sql` é todo `CREATE TABLE IF NOT EXISTS`, então um banco que já
-- existe NUNCA ganharia uma coluna nova: o `IF NOT EXISTS` encontra a tabela,
-- não faz nada, e o código passa a consultar uma coluna que não está lá. O
-- sintoma seria `no such column: espec` na primeira execução avulsa de quem já
-- usa o produto — e em nenhuma máquina nova, que é o pior tipo de falha.
--
-- Daí este arquivo, e daí o `aplicarAlteracoes` em `src/lib/db.ts`, que roda os
-- arquivos deste diretório em ordem lexicográfica (que é cronológica, porque o
-- prefixo é data) e registra o que já aplicou.
--
-- Este arquivo roda **só em banco que já existia**. Banco novo nasce com tudo
-- pelo `schema.sql`, e o aplicador marca a alteração como aplicada sem executar
-- — ver o `aplicarAlteracoes`. É o que permite que aqui não haja tolerância a
-- erro nenhum: se algo neste arquivo falhar, é defeito, e ele sobe.

ALTER TABLE execucoes ADD COLUMN espec TEXT;

-- E o gatilho de UPDATE restrito precisa passar a proteger a coluna nova: ele
-- é o que afirma que `template`, `template_sha`, `plan_hash`, `destino`,
-- `token_fp` — e agora `espec` — são o que a procedência DIZ, e não algo que uma
-- execução posterior reescreve. Num banco antigo o gatilho já existe sem ela, e
-- `CREATE TRIGGER IF NOT EXISTS` não o substituiria: por isso o DROP.
DROP TRIGGER IF EXISTS execucoes_update_restrito;

CREATE TRIGGER execucoes_update_restrito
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
