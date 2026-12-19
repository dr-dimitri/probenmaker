use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use std::path::Path;
use std::sync::{Mutex, MutexGuard};
use tauri::State;

pub struct Database(pub Mutex<Connection>);

impl Database {
    pub fn open(path: &Path) -> Result<Self, Box<dyn std::error::Error>> {
        let mut connection = Connection::open(path)?;
        let migration = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let version: u32 = migration.pragma_query_value(None, "user_version", |row| row.get(0))?;
        match version {
            0 => migration.execute_batch(
                "CREATE TABLE pool (
                    id INTEGER PRIMARY KEY CHECK(id = 1),
                    generation INTEGER NOT NULL,
                    snapshot TEXT CHECK(snapshot IS NULL OR json_valid(snapshot))
                 );
                 INSERT INTO pool VALUES (1, 0, NULL);
                 CREATE TABLE leases (name TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL);
                 CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                 PRAGMA user_version = 1;",
            )?,
            1 => {}
            _ => return Err("Diese Datenbank benötigt eine neuere Version von Probenmaker.".into()),
        }
        migration.commit()?;
        Ok(Self(Mutex::new(connection)))
    }

    fn connection(&self) -> MutexGuard<'_, Connection> {
        // A dropped rusqlite transaction rolls back before the guard is released.
        self.0.lock().unwrap_or_else(|error| error.into_inner())
    }

    pub fn setting(&self, key: &str) -> rusqlite::Result<Option<String>> {
        self.connection()
            .query_row("SELECT value FROM settings WHERE key = ?1", [key], |row| {
                row.get(0)
            })
            .optional()
    }

    pub(crate) fn set(&self, key: &str, value: Option<&str>) -> rusqlite::Result<()> {
        let db = self.connection();
        if let Some(value) = value {
            db.execute(
                "INSERT INTO settings (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                [key, value],
            )?;
        } else {
            db.execute("DELETE FROM settings WHERE key = ?1", [key])?;
        }
        Ok(())
    }

    fn snapshot(&self, since: Option<i64>) -> rusqlite::Result<(i64, Option<String>)> {
        self.connection().query_row(
            "SELECT generation, CASE WHEN generation = ?1 THEN NULL ELSE snapshot END FROM pool WHERE id = 1",
            [since],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
    }

    // Local edits change this generation even when the signed pool revision is unchanged.
    fn commit(&self, generation: i64, data: &str) -> rusqlite::Result<bool> {
        let changed = self.connection().execute(
            "UPDATE pool SET generation = generation + 1, snapshot = ?2 WHERE generation = ?1",
            params![generation, data],
        )?;
        Ok(changed == 1)
    }

    fn acquire(&self, name: &str, owner: &str, ttl: u32) -> rusqlite::Result<bool> {
        // Both expressions use the same SQLite clock within one statement.
        let changed = self.connection().execute(
            "INSERT INTO leases (name, owner, expires)
             VALUES (?1, ?2, CAST(unixepoch('subsec') * 1000 AS INTEGER) + ?3)
             ON CONFLICT(name) DO UPDATE SET owner = excluded.owner, expires = excluded.expires
             WHERE leases.expires <= excluded.expires - ?3 OR leases.expires > excluded.expires",
            params![name, owner, ttl],
        )?;
        Ok(changed == 1)
    }

    fn release(&self, name: &str, owner: &str) -> rusqlite::Result<()> {
        self.connection().execute(
            "DELETE FROM leases WHERE name = ?1 AND owner = ?2",
            [name, owner],
        )?;
        Ok(())
    }
}

fn db_error(error: rusqlite::Error) -> String {
    format!("Zugriff auf den lokalen Speicher fehlgeschlagen ({error})")
}

#[tauri::command]
pub async fn get_setting(db: State<'_, Database>, key: String) -> Result<Option<String>, String> {
    db.setting(&key).map_err(db_error)
}

#[tauri::command]
pub async fn set_setting(
    db: State<'_, Database>,
    key: String,
    value: Option<String>,
) -> Result<(), String> {
    if matches!(key.as_str(), "folder" | "granted_paths") {
        return Err("denied".into());
    }
    db.set(&key, value.as_deref()).map_err(db_error)
}

#[tauri::command]
pub async fn read_pool(
    db: State<'_, Database>,
    since: Option<i64>,
) -> Result<(i64, Option<String>), String> {
    db.snapshot(since).map_err(db_error)
}

#[tauri::command]
pub async fn write_pool(
    db: State<'_, Database>,
    generation: i64,
    data: String,
) -> Result<bool, String> {
    db.commit(generation, &data).map_err(db_error)
}

#[tauri::command]
pub async fn acquire_lease(
    db: State<'_, Database>,
    name: String,
    owner: String,
    ttl: u32,
) -> Result<bool, String> {
    db.acquire(&name, &owner, ttl).map_err(db_error)
}

#[tauri::command]
pub async fn release_lease(
    db: State<'_, Database>,
    name: String,
    owner: String,
) -> Result<(), String> {
    db.release(&name, &owner).map_err(db_error)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn migration_rolls_back_and_rejects_newer_versions() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("test.db");
        let old = Connection::open(&path).unwrap();
        old.execute_batch(
            "CREATE TABLE settings(note TEXT); INSERT INTO settings VALUES ('erhalten');",
        )
        .unwrap();
        // CREATE TABLE settings fails halfway through migration. No partial schema may survive.
        assert!(Database::open(&path).is_err());
        let schema: String = old
            .query_row(
                "SELECT group_concat(name) FROM sqlite_schema WHERE type = 'table'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(schema, "settings");
        assert_eq!(
            old.pragma_query_value(None, "user_version", |row| row.get::<_, u32>(0))
                .unwrap(),
            0
        );
        old.pragma_update(None, "user_version", 99).unwrap();
        assert!(Database::open(&path).is_err());
        assert_eq!(
            old.query_row("SELECT note FROM settings", [], |row| row
                .get::<_, String>(0))
                .unwrap(),
            "erhalten"
        );
    }

    #[test]
    fn local_settings_and_pool_survive_reopening() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("test.db");
        let db = Database::open(&path).unwrap();
        db.set("library", Some("Übung")).unwrap();
        assert_eq!(db.snapshot(None).unwrap(), (0, None));
        assert!(db.commit(0, "{}").unwrap());
        drop(db);
        let reopened = Database::open(&path).unwrap();
        assert_eq!(
            reopened.setting("library").unwrap().as_deref(),
            Some("Übung")
        );
        reopened.set("library", None).unwrap();
        assert_eq!(reopened.setting("library").unwrap(), None);
        assert!(reopened.commit(1, "{").is_err());
        assert_eq!(reopened.snapshot(None).unwrap(), (1, Some("{}".into())));
        assert_eq!(reopened.snapshot(Some(1)).unwrap(), (1, None));
    }

    #[test]
    fn two_connections_respect_generation_and_leases() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("test.db");
        let a = Database::open(&path).unwrap();
        let b = Database::open(&path).unwrap();
        assert!(a.commit(0, "{}").unwrap());
        assert!(!b.commit(0, "[]").unwrap());
        assert_eq!(b.snapshot(None).unwrap(), (1, Some("{}".into())));
        assert!(a.acquire("update", "a", 45000).unwrap());
        b.release("update", "b").unwrap();
        assert!(!b.acquire("update", "b", 45000).unwrap());
        a.release("update", "a").unwrap();
        assert!(b.acquire("update", "b", 0).unwrap());
        assert!(a.acquire("update", "a", 45000).unwrap());
    }
}
