CREATE TABLE `payment_audit_log` (
	`id` int AUTO_INCREMENT NOT NULL,
	`paymentRequestId` int NOT NULL,
	`actorUserId` int NOT NULL,
	`action` enum('PAYMENT_APPROVED','PAYMENT_REJECTED') NOT NULL,
	`trxId` varchar(32) NOT NULL,
	`amountPoints` int NOT NULL,
	`note` varchar(200),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `payment_audit_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `payment_ledger` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`paymentRequestId` int NOT NULL,
	`entryType` enum('CREDIT','DEBIT') NOT NULL,
	`amountPoints` int NOT NULL,
	`balanceAfter` int NOT NULL,
	`trxId` varchar(32) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `payment_ledger_id` PRIMARY KEY(`id`),
	CONSTRAINT `payment_ledger_paymentRequestId_unique` UNIQUE(`paymentRequestId`)
);
--> statement-breakpoint
CREATE TABLE `payment_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`type` enum('DEPOSIT','WITHDRAW') NOT NULL,
	`channel` enum('BKASH','NAGAD','ROCKET','BANK','CARD','OTHER') NOT NULL,
	`amountPoints` int NOT NULL,
	`trxId` varchar(32) NOT NULL,
	`note` varchar(200),
	`status` enum('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
	`reviewedBy` int,
	`reviewedAt` timestamp,
	`reviewNote` varchar(200),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `payment_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `payment_requests_trxId_unique` UNIQUE(`trxId`)
);
