CREATE TABLE `player_creations` (
	`request_key` text PRIMARY KEY NOT NULL,
	`player_id` integer NOT NULL,
	`creation_hash` text NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `matches` ADD `opening_review` integer DEFAULT false NOT NULL;
--> statement-breakpoint
-- Na 0009, cancelar, remarcar com limpeza e finalizar novamente exigia
-- pelo menos três revisões. A 0010 não permite distinguir a origem das
-- amostras nesses casos. Preserve-as até a conferência, mesmo se só há uma.
UPDATE matches SET opening_review = 1
WHERE status = 'finalized' AND revision >= 3
  AND EXISTS (SELECT 1 FROM opening_cohorts WHERE match_id = matches.id);
