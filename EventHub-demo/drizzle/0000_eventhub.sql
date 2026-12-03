CREATE TABLE accounts(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE, salt TEXT NOT NULL, hash TEXT NOT NULL, recovery TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE sessions(digest TEXT PRIMARY KEY, userId INTEGER NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE schedule(id INTEGER PRIMARY KEY, base INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE bookings(id INTEGER PRIMARY KEY, eventId INTEGER NOT NULL, userId INTEGER NOT NULL REFERENCES accounts(id), status TEXT NOT NULL);
--> statement-breakpoint
CREATE UNIQUE INDEX active_booking ON bookings(userId,eventId) WHERE status!='Cancelled';
--> statement-breakpoint
CREATE TABLE attempts(key TEXT PRIMARY KEY, hits INTEGER NOT NULL);
