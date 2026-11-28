CREATE TABLE `sheet_connections` (
	`owner` text PRIMARY KEY NOT NULL,
	`endpoint` text NOT NULL,
	`secret` text NOT NULL,
	`workbook` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `diary_records` (
	`owner` text NOT NULL,
	`id` text NOT NULL,
	`kind` text NOT NULL,
	`payload` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`owner`, `id`)
);
