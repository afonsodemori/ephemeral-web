ALTER TABLE `items` ADD `transcode_status` text;--> statement-breakpoint
ALTER TABLE `items` ADD `original_playable` integer;--> statement-breakpoint
ALTER TABLE `items` ADD `transcoded_size` integer;--> statement-breakpoint
ALTER TABLE `items` ADD `transcoded_at` integer;--> statement-breakpoint
ALTER TABLE `items` ADD `poster_at` integer;--> statement-breakpoint
CREATE INDEX `items_transcode_status_idx` ON `items` (`transcode_status`);