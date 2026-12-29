ALTER TABLE `matches` ADD `historical_lineups` text;
--> statement-breakpoint
ALTER TABLE matches ADD history_review integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE opening_cohorts ADD source_date text;
--> statement-breakpoint
-- Uma remarcação limpa o resultado, mas a 0009 deixava a amostra para trás.
DELETE FROM opening_cohorts WHERE match_id IN (SELECT id FROM matches WHERE result IS NULL);
--> statement-breakpoint
-- Na 0009 a primeira revisão após finalizar pode ser um cancelamento ou
-- a devolução automática. Substituir o resultado e cancelar de novo requer
-- pelo menos três revisões. Depois disso o ID já não comprova a origem.
UPDATE matches SET historical_lineups = json_object(
  'planned', json(planned), 'effective', json_extract(result, '$.composition')
)
WHERE ((status = 'cancelled' AND revision IN (1, 2)) OR (status = 'draft' AND revision = 1))
  AND json_type(result, '$.composition') = 'object'
  AND EXISTS (SELECT 1 FROM opening_cohorts WHERE match_id = matches.id);
--> statement-breakpoint
-- Amostras de origem incerta ficam disponíveis para conferência, sem
-- participar do cálculo. Há também cancelamentos sem nenhum estreante.
UPDATE matches SET history_review = 1
WHERE status <> 'finalized' AND result IS NOT NULL AND historical_lineups IS NULL
  AND (status = 'cancelled' OR EXISTS (SELECT 1 FROM opening_cohorts WHERE match_id = matches.id)
    OR EXISTS (SELECT 1 FROM json_each(matches.result, '$.keepers') WHERE json_extract(value, '$.full') = 0));
--> statement-breakpoint
UPDATE opening_cohorts SET source_date = (
  SELECT date FROM matches WHERE id = opening_cohorts.match_id
    AND (status = 'finalized' OR historical_lineups IS NOT NULL)
);
--> statement-breakpoint
-- Os placares encerrados antes desta migração ainda carregavam a revisão antiga.
UPDATE matches SET live_revision = 0 WHERE status IN ('cancelled', 'finalized');
