CREATE TABLE jobs (
  id TEXT PRIMARY KEY NOT NULL, digest TEXT NOT NULL UNIQUE,
  created INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'waiting',
  pr INTEGER, updated INTEGER NOT NULL, opened INTEGER
);
--> statement-breakpoint
CREATE TABLE tickets (
  id TEXT PRIMARY KEY NOT NULL, job TEXT NOT NULL, secret TEXT NOT NULL,
  digest TEXT NOT NULL, proof TEXT NOT NULL UNIQUE,
  origin TEXT, task TEXT, created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE parts (
  job TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL, content BLOB NOT NULL, PRIMARY KEY (job, seq)
);
--> statement-breakpoint
CREATE TABLE attempts (
  origin TEXT NOT NULL, minute INTEGER NOT NULL, count INTEGER NOT NULL,
  PRIMARY KEY (origin, minute)
);
--> statement-breakpoint
CREATE INDEX job_date ON jobs(created);
--> statement-breakpoint
CREATE INDEX ticket_date ON tickets(created);
--> statement-breakpoint
CREATE INDEX ticket_origin ON tickets(origin, created);
--> statement-breakpoint
CREATE INDEX ticket_task ON tickets(task, created);
--> statement-breakpoint
CREATE TABLE proof_key (id INTEGER PRIMARY KEY CHECK(id=1), secret TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE requests (nonce TEXT PRIMARY KEY NOT NULL, expires INTEGER NOT NULL);
