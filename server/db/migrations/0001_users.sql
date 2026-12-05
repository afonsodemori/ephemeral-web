CREATE TABLE `users` (
	`github_id` integer PRIMARY KEY NOT NULL,
	`login` text NOT NULL,
	`avatar_url` text,
	`created_at` integer NOT NULL,
	`last_login_at` integer NOT NULL,
	`banned_at` integer
);
--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_items` (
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
	FOREIGN KEY (`created_by`) REFERENCES `users`(`github_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "items_kind_check" CHECK("__new_items"."kind" IN ('link', 'paste', 'file'))
);
--> statement-breakpoint
INSERT INTO `__new_items`("id", "key", "kind", "target_url", "content", "created_by", "created_at", "expires_at", "disabled_at", "deleted_at", "purged_at") SELECT "id", "key", "kind", "target_url", "content", "created_by", "created_at", "expires_at", "disabled_at", "deleted_at", "purged_at" FROM `items`;--> statement-breakpoint
DROP TABLE `items`;--> statement-breakpoint
ALTER TABLE `__new_items` RENAME TO `items`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `items_key_unique` ON `items` (`key`);--> statement-breakpoint
CREATE INDEX `items_expires_at_idx` ON `items` (`expires_at`);--> statement-breakpoint
CREATE INDEX `items_created_by_idx` ON `items` (`created_by`);