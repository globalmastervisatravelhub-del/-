CREATE TABLE `arcade_settings` (
	`id` int NOT NULL,
	`settingsJson` text NOT NULL,
	`updatedBy` int NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `arcade_settings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `blackjack_hands` ADD `profitFactor` float DEFAULT 1 NOT NULL;