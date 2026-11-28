CREATE TABLE `acknowledgements` (
	`id` int AUTO_INCREMENT NOT NULL,
	`patientId` int NOT NULL,
	`medicationId` int NOT NULL,
	`scheduledFor` timestamp NOT NULL,
	`name` varchar(60) NOT NULL,
	`note` varchar(280),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `acknowledgements_id` PRIMARY KEY(`id`),
	CONSTRAINT `ack_unique` UNIQUE(`medicationId`,`scheduledFor`)
);
--> statement-breakpoint
CREATE TABLE `dose_reminders` (
	`id` int AUTO_INCREMENT NOT NULL,
	`medicationId` int NOT NULL,
	`scheduledFor` timestamp NOT NULL,
	`snoozedUntil` timestamp,
	`lastPushedAt` timestamp,
	CONSTRAINT `dose_reminders_id` PRIMARY KEY(`id`),
	CONSTRAINT `reminder_unique` UNIQUE(`medicationId`,`scheduledFor`)
);
--> statement-breakpoint
CREATE TABLE `patient_members` (
	`id` int AUTO_INCREMENT NOT NULL,
	`patientId` int NOT NULL,
	`userId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `patient_members_id` PRIMARY KEY(`id`),
	CONSTRAINT `member_unique` UNIQUE(`patientId`,`userId`)
);
--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`endpoint` varchar(700) NOT NULL,
	`p256dh` varchar(200) NOT NULL,
	`auth` varchar(100) NOT NULL,
	`userAgent` varchar(255),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `push_subscriptions_id` PRIMARY KEY(`id`),
	CONSTRAINT `push_endpoint_unique` UNIQUE(`endpoint`)
);
--> statement-breakpoint
ALTER TABLE `alerts` ADD `pushed` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `dose_logs` ADD `loggedByUserId` int;--> statement-breakpoint
ALTER TABLE `dose_logs` ADD `loggedByName` varchar(120);--> statement-breakpoint
ALTER TABLE `medications` ADD `scheduleType` enum('daily','interval','weekly','as_needed') DEFAULT 'daily' NOT NULL;--> statement-breakpoint
ALTER TABLE `medications` ADD `intervalDays` int DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `medications` ADD `weekdays` json;--> statement-breakpoint
ALTER TABLE `medications` ADD `taperSteps` json;--> statement-breakpoint
ALTER TABLE `medications` ADD `maxPerDay` int;--> statement-breakpoint
ALTER TABLE `medications` ADD `packSize` decimal(10,2);--> statement-breakpoint
ALTER TABLE `patients` ADD `language` varchar(10) DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE `patients` ADD `inviteToken` varchar(48);--> statement-breakpoint
ALTER TABLE `patients` ADD `safetyReport` json;--> statement-breakpoint
ALTER TABLE `patients` ADD `safetyCheckedAt` timestamp;--> statement-breakpoint
ALTER TABLE `patients` ADD CONSTRAINT `patients_inviteToken_unique` UNIQUE(`inviteToken`);--> statement-breakpoint
CREATE INDEX `ack_patient_idx` ON `acknowledgements` (`patientId`);--> statement-breakpoint
CREATE INDEX `member_user_idx` ON `patient_members` (`userId`);--> statement-breakpoint
CREATE INDEX `push_user_idx` ON `push_subscriptions` (`userId`);