ALTER TABLE `matches` ADD `request_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `matches_request_key_unique` ON `matches` (`request_key`);