CREATE TABLE `web_grants` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`kind` text NOT NULL,
	`challenge` text NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `web_grants_expiry` ON `web_grants` (`expires`);