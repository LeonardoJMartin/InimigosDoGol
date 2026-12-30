CREATE TABLE `newcomer_estimates` (
	`year` integer NOT NULL,
	`player_id` integer NOT NULL,
	`rating` real NOT NULL,
	PRIMARY KEY(`year`, `player_id`),
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `matches` ADD `opening_roster` text;
--> statement-breakpoint
-- Só generalize uma amostra antiga se todas as listas da data coincidirem.
-- As referências individuais continuam tendo precedência.
UPDATE matches SET opening_roster = (
  SELECT min(active_ids) FROM opening_cohorts
  WHERE match_id = matches.id AND source_date = matches.date
  HAVING count(DISTINCT active_ids) = 1
);
