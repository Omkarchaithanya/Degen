CREATE TABLE `degen_snapshots` (
	`sessionHash` varchar(64) NOT NULL,
	`snapshot` json NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `degen_snapshots_sessionHash` PRIMARY KEY(`sessionHash`)
);
