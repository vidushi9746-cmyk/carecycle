CREATE TABLE `alerts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`patientId` int NOT NULL,
	`kind` enum('missed_dose','low_stock') NOT NULL,
	`dedupeKey` varchar(160) NOT NULL,
	`title` varchar(255) NOT NULL,
	`message` text NOT NULL,
	`notified` boolean NOT NULL DEFAULT false,
	`readAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `alerts_id` PRIMARY KEY(`id`),
	CONSTRAINT `alerts_dedupeKey_unique` UNIQUE(`dedupeKey`)
);
--> statement-breakpoint
CREATE TABLE `app_settings` (
	`key` varchar(64) NOT NULL,
	`value` text,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `app_settings_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
CREATE TABLE `chat_messages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`patientId` int NOT NULL,
	`role` enum('user','assistant') NOT NULL,
	`content` text NOT NULL,
	`actions` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `chat_messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `dose_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`patientId` int NOT NULL,
	`medicationId` int NOT NULL,
	`scheduledFor` timestamp NOT NULL,
	`status` enum('taken','skipped') NOT NULL,
	`loggedAt` timestamp NOT NULL DEFAULT (now()),
	`stockDeducted` decimal(8,2) NOT NULL DEFAULT '0',
	`source` varchar(20) NOT NULL DEFAULT 'app',
	CONSTRAINT `dose_logs_id` PRIMARY KEY(`id`),
	CONSTRAINT `dose_unique` UNIQUE(`medicationId`,`scheduledFor`)
);
--> statement-breakpoint
CREATE TABLE `medications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`patientId` int NOT NULL,
	`name` varchar(160) NOT NULL,
	`strength` varchar(80),
	`form` varchar(40),
	`dosePerIntake` decimal(8,2) NOT NULL DEFAULT '1',
	`doseUnit` varchar(30) NOT NULL DEFAULT 'tablet',
	`times` json NOT NULL,
	`instructions` varchar(255),
	`purpose` varchar(255),
	`aiSummary` text,
	`startDate` date,
	`endDate` date,
	`stockQuantity` decimal(10,2) NOT NULL DEFAULT '0',
	`refillThresholdDays` int NOT NULL DEFAULT 5,
	`active` boolean NOT NULL DEFAULT true,
	`sourceScanId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `medications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `patients` (
	`id` int AUTO_INCREMENT NOT NULL,
	`ownerId` int NOT NULL,
	`name` varchar(120) NOT NULL,
	`age` int,
	`conditions` text,
	`allergies` text,
	`notes` text,
	`timezone` varchar(64) NOT NULL DEFAULT 'UTC',
	`shareToken` varchar(48),
	`graceMinutes` int NOT NULL DEFAULT 60,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `patients_id` PRIMARY KEY(`id`),
	CONSTRAINT `patients_shareToken_unique` UNIQUE(`shareToken`)
);
--> statement-breakpoint
CREATE TABLE `scans` (
	`id` int AUTO_INCREMENT NOT NULL,
	`patientId` int NOT NULL,
	`kind` enum('prescription','medicine') NOT NULL,
	`fileKey` varchar(255) NOT NULL,
	`fileUrl` varchar(512) NOT NULL,
	`mimeType` varchar(80) NOT NULL,
	`status` enum('done','failed') NOT NULL,
	`result` json,
	`error` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `scans_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `alerts_patient_idx` ON `alerts` (`patientId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `chat_patient_idx` ON `chat_messages` (`patientId`);--> statement-breakpoint
CREATE INDEX `dose_patient_idx` ON `dose_logs` (`patientId`,`scheduledFor`);--> statement-breakpoint
CREATE INDEX `meds_patient_idx` ON `medications` (`patientId`);--> statement-breakpoint
CREATE INDEX `patients_owner_idx` ON `patients` (`ownerId`);--> statement-breakpoint
CREATE INDEX `scans_patient_idx` ON `scans` (`patientId`);