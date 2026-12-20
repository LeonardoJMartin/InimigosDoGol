CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`trophies_public` integer DEFAULT false NOT NULL,
	CONSTRAINT "settings_singleton" CHECK("settings"."id" = 1),
	CONSTRAINT "settings_trophies_public_boolean" CHECK("settings"."trophies_public" IN (0, 1))
);
--> statement-breakpoint
INSERT INTO `settings` (`id`, `trophies_public`) VALUES (1, 0);
