CREATE TABLE `items` (
	`id` integer PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`kind` text NOT NULL,
	`target_url` text,
	`content` text,
	`created_by` integer,
	`created_at` integer NOT NULL,
	`expires_at` integer,
	`disabled_at` integer,
	`deleted_at` integer,
	`purged_at` integer,
	CONSTRAINT "items_kind_check" CHECK("items"."kind" IN ('link', 'paste', 'file'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `items_key_unique` ON `items` (`key`);--> statement-breakpoint
CREATE INDEX `items_expires_at_idx` ON `items` (`expires_at`);--> statement-breakpoint
CREATE INDEX `items_created_by_idx` ON `items` (`created_by`);