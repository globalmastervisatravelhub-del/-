CREATE TABLE `blackjack_hands` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`stake` int NOT NULL,
	`playerCards` text NOT NULL,
	`dealerCards` text NOT NULL,
	`deck` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `blackjack_hands_id` PRIMARY KEY(`id`),
	CONSTRAINT `blackjack_hands_userId_unique` UNIQUE(`userId`)
);
--> statement-breakpoint
CREATE TABLE `game_rounds` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`game` varchar(32) NOT NULL,
	`stake` int NOT NULL,
	`payout` int NOT NULL DEFAULT 0,
	`detail` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `game_rounds_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `wallets` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`balance` int NOT NULL DEFAULT 1000,
	`lastRefillDate` varchar(10),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `wallets_id` PRIMARY KEY(`id`),
	CONSTRAINT `wallets_userId_unique` UNIQUE(`userId`)
);
