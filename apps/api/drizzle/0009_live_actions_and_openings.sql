CREATE TABLE `live_actions` (
	`match_id` integer NOT NULL,
	`action_id` text NOT NULL,
	`payload` text NOT NULL,
	PRIMARY KEY(`match_id`, `action_id`),
	FOREIGN KEY (`match_id`) REFERENCES `matches`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `opening_cohorts` (
	`match_id` integer NOT NULL,
	`player_id` integer NOT NULL,
	`active_ids` text NOT NULL,
	PRIMARY KEY(`match_id`, `player_id`),
	FOREIGN KEY (`match_id`) REFERENCES `matches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `matches` ADD `live_revision` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
INSERT INTO opening_cohorts (match_id, player_id, active_ids)
SELECT match_id, player_id, json_extract(snapshot, '$.openingActiveIds')
FROM rating_history WHERE json_type(snapshot, '$.openingActiveIds') = 'array';
--> statement-breakpoint
UPDATE matches SET result = json_remove(result, '$.liveSource'), revision = revision + 1
WHERE status = 'cancelled' AND json_type(result, '$.liveSource') IS NOT NULL;
