CREATE TABLE `reports` (
	`id` integer PRIMARY KEY NOT NULL,
	`item_key` text NOT NULL,
	`reason` text NOT NULL,
	`details` text NOT NULL,
	`reporter_email` text,
	`created_at` integer NOT NULL,
	`notified_at` integer,
	CONSTRAINT "reports_reason_check" CHECK("reports"."reason" IN ('phishing', 'malware', 'spam', 'illegal', 'copyright', 'other'))
);
--> statement-breakpoint
CREATE INDEX `reports_created_at_idx` ON `reports` (`created_at`);