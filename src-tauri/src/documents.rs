//! Documents remain portable. Only a selected folder and files explicitly
//! opened by the teacher are accessible from the frontend.
use crate::database::Database;
use base64::{engine::general_purpose::STANDARD, Engine};
use rfd::AsyncFileDialog;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeSet,
    fs::{self, File, Metadata},
    io::{self, Read, Seek, Write},
    path::{Component, Path, PathBuf},
    sync::{Mutex, MutexGuard},
    time::UNIX_EPOCH,
};
use tauri::State;
use tempfile::NamedTempFile;

const EXT: &str = "probenmaker";
const MAX_DOCUMENT: u64 = 32 * 1024 * 1024;
const MAX_COLLECTION: u64 = 128 * 1024 * 1024;
type Response<T> = Result<T, &'static str>;

fn error(e: io::Error) -> &'static str {
    match e.kind() {
        io::ErrorKind::NotFound => "missing",
        io::ErrorKind::PermissionDenied => "denied",
        _ => "io",
    }
}

fn extension(path: &Path, ext: &str) -> bool {
    path.extension()
        .is_some_and(|s| s.eq_ignore_ascii_case(ext))
}

// Windows treats device names as reserved even when followed by an extension.
fn device_name(name: &str) -> bool {
    let first = name
        .split('.')
        .next()
        .unwrap_or_default()
        .trim_end()
        .to_ascii_uppercase();
    matches!(
        first.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
    ) || matches!(
        first
            .strip_prefix("COM")
            .or_else(|| first.strip_prefix("LPT")),
        Some("1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "¹" | "²" | "³")
    )
}

fn valid_path(path: &Path) -> bool {
    path.is_absolute()
        && path.components().all(|component| match component {
            Component::ParentDir => false,
            // The drive letter is a Prefix, not a Normal component. A colon in
            // a Normal component could refer to an NTFS alternate data stream.
            Component::Normal(part) => part
                .to_str()
                .is_some_and(|part| !(part.contains(':') || cfg!(windows) && device_name(part))),
            _ => true,
        })
}

struct Library {
    root: PathBuf,
    data: PathBuf,
    first_use: bool,
    grants: BTreeSet<PathBuf>,
    imports: BTreeSet<PathBuf>,
    grant_warning: bool,
}

// Serialize checks and replacements across WebViews. Never hold this lock
// while awaiting a native dialog.
pub struct Documents(Mutex<Library>);

impl Documents {
    pub fn new(root: PathBuf, data: PathBuf, default_folder: bool) -> Self {
        let first_use = default_folder && matches!(root.try_exists(), Ok(false));
        Self(Mutex::new(Library {
            root,
            data: data.canonicalize().unwrap_or(data),
            first_use,
            grants: BTreeSet::new(),
            imports: BTreeSet::new(),
            grant_warning: false,
        }))
    }

    fn lock(&self) -> Response<MutexGuard<'_, Library>> {
        self.0.lock().map_err(|_| "io")
    }

    pub fn grant(&self, path: PathBuf, db: &Database) -> Response<()> {
        let mut library = self.lock()?;
        library.check_input(&path)?;
        if extension(&path, EXT) && !path.starts_with(&library.root) {
            library.update_grants(db, None, Some(&path));
        } else {
            library.grants.insert(path);
        }
        Ok(())
    }

    pub fn restore(&self, db: &Database) -> Response<()> {
        if let Some(value) = db.setting("granted_paths").map_err(|_| "io")? {
            let paths: Vec<PathBuf> = serde_json::from_str(&value).map_err(|_| "invalid")?;
            // Temporarily disconnected locations remain known. Every file
            // operation rechecks the current scope and directory.
            self.lock()?.grants.extend(
                paths
                    .into_iter()
                    .filter(|path| valid_path(path) && extension(path, EXT)),
            );
        }
        Ok(())
    }

    fn dialog(&self) -> Response<AsyncFileDialog> {
        let root = self.lock()?.root.clone();
        let dialog = AsyncFileDialog::new().set_can_create_directories(true);
        Ok(if root.is_dir() {
            dialog.set_directory(root)
        } else {
            dialog
        })
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listing {
    root: PathBuf,
    paths: BTreeSet<PathBuf>,
    missing: bool,
    grant_warning: bool,
}

impl Library {
    fn check_input(&self, path: &Path) -> Response<()> {
        if !valid_path(path) || !(extension(path, EXT) || extension(path, "json")) {
            return Err("denied");
        }
        self.allowed_dir(path.parent().ok_or("invalid")?)?;
        regular(path).map(|_| ())
    }

    fn allow_read(&mut self, path: &Path) -> Response<()> {
        if self.imports.remove(path) {
            self.check_input(path)
        } else {
            self.check(path, false)
        }
    }

    fn update_grants(&mut self, db: &Database, old: Option<&Path>, new: Option<&Path>) {
        if let Some(old) = old {
            self.grants.remove(old);
        }
        if let Some(new) = new {
            self.grants.insert(new.into());
        }
        let paths: Vec<_> = self
            .grants
            .iter()
            .filter(|path| extension(path, EXT) && !path.starts_with(&self.root))
            .collect();
        // A metadata failure does not undo an already committed file. Keep the
        // new in-memory paths and retry the complete list on the next change.
        self.grant_warning = match serde_json::to_string(&paths) {
            Ok(json) => db.set("granted_paths", Some(&json)).is_err(),
            Err(_) => true,
        };
    }

    fn prepare_for_save(&mut self) -> Response<()> {
        // Never recreate a missing external folder. Only the unused default
        // directory is created automatically, and only on an explicit write.
        if self.first_use && !self.root.try_exists().map_err(error)? {
            self.allowed_dir(self.root.parent().ok_or("invalid")?)?;
            fs::create_dir(&self.root).map_err(error)?;
        }
        self.first_use = false;
        Ok(())
    }

    fn allowed_dir(&self, path: &Path) -> Response<()> {
        let directory = path.canonicalize().map_err(error)?;
        if directory.starts_with(&self.data) || !fs::symlink_metadata(path).map_err(error)?.is_dir()
        {
            return Err("denied");
        }
        #[cfg(all(debug_assertions, feature = "smoke", not(test)))]
        if !directory.starts_with(self.data.parent().ok_or("denied")?) {
            return Err("denied");
        }
        Ok(())
    }

    fn check(&self, path: &Path, writing: bool) -> Response<()> {
        if !valid_path(path) {
            return Err("denied");
        }
        if !extension(path, EXT) && (writing || !extension(path, "json")) {
            return Err("denied");
        }
        if !self.grants.contains(path) && (!extension(path, EXT) || !path.starts_with(&self.root)) {
            return Err("denied");
        }
        self.allowed_dir(path.parent().ok_or("invalid")?)?;
        for parent in path
            .ancestors()
            .skip(1)
            .take_while(|p| p.starts_with(&self.root))
        {
            if !fs::symlink_metadata(parent).map_err(error)?.is_dir() {
                return Err("denied");
            }
        }
        Ok(())
    }

    fn list(&self) -> Response<Listing> {
        let mut paths: BTreeSet<_> = self
            .grants
            .iter()
            .filter(|p| self.check(p, true).is_ok() && regular(p).is_ok())
            .cloned()
            .collect();
        let available = self.allowed_dir(&self.root).is_ok();
        if available {
            let mut folders = vec![self.root.clone()];
            while let Some(folder) = folders.pop() {
                let entries = match fs::read_dir(&folder) {
                    Ok(entries) => entries,
                    Err(e) if folder == self.root => return Err(error(e)),
                    Err(_) => continue,
                };
                for entry in entries {
                    let entry = entry.map_err(error)?;
                    let meta = entry.metadata().map_err(error)?;
                    // DirEntry::metadata does not follow symbolic links or junctions.
                    if meta.is_dir() && self.allowed_dir(&entry.path()).is_ok() {
                        folders.push(entry.path());
                    } else if meta.is_file() && extension(&entry.path(), EXT) {
                        paths.insert(entry.path());
                    }
                }
            }
        }
        Ok(Listing {
            root: self.root.clone(),
            paths,
            missing: !available && !self.first_use,
            grant_warning: self.grant_warning,
        })
    }
}

#[tauri::command]
pub async fn choose_folder(
    documents: State<'_, Documents>,
    db: State<'_, Database>,
) -> Response<Option<PathBuf>> {
    let Some(folder) = documents
        .dialog()?
        .set_title("Probenordner auswählen")
        .pick_folder()
        .await
    else {
        return Ok(None);
    };
    let path = folder.path().to_path_buf();
    let mut library = documents.lock()?;
    library.allowed_dir(&path)?;
    db.set("folder", Some(path.to_str().ok_or("invalid")?))
        .map_err(|_| "io")?;
    library.root = path.clone();
    library.first_use = false;
    Ok(Some(path))
}

#[tauri::command]
pub async fn list_files(documents: State<'_, Documents>) -> Response<Listing> {
    documents.lock()?.list()
}

#[tauri::command]
pub async fn choose_files(
    documents: State<'_, Documents>,
    db: State<'_, Database>,
    multiple: bool,
) -> Response<Vec<PathBuf>> {
    let dialog = documents
        .dialog()?
        .set_title("Proben öffnen")
        .add_filter("Proben", &[EXT, "json"]);
    let files = if multiple {
        dialog.pick_files().await.unwrap_or_default()
    } else {
        dialog.pick_file().await.into_iter().collect()
    };
    let paths: Vec<_> = files.into_iter().map(|f| f.path().to_path_buf()).collect();
    if multiple {
        // Importing creates a managed copy. Only allow one read of the source.
        documents.lock()?.imports = paths.iter().cloned().collect();
    } else if let Some(path) = paths.first() {
        documents.grant(path.clone(), &db)?;
    }
    Ok(paths)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stamp {
    path: PathBuf,
    revision: String,
    updated_at: u64,
}

#[derive(Serialize)]
pub struct Document {
    #[serde(flatten)]
    stamp: Stamp,
    data: String,
}

fn stamp(path: &Path, revision: String, meta: &Metadata) -> Stamp {
    let updated_at = meta
        .modified()
        .unwrap_or(UNIX_EPOCH)
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;
    Stamp {
        path: path.into(),
        revision,
        updated_at,
    }
}

fn regular(path: &Path) -> Response<Metadata> {
    let meta = fs::symlink_metadata(path).map_err(error)?;
    if !meta.is_file() {
        return Err("denied");
    }
    Ok(meta)
}

fn digest(data: &[u8]) -> String {
    format!("{:x}", Sha256::digest(data))
}

fn read(path: &Path) -> Response<Document> {
    let limit = if extension(path, EXT) {
        MAX_DOCUMENT
    } else {
        MAX_COLLECTION
    };
    let meta = regular(path)?;
    if meta.len() > limit {
        return Err("too_large");
    }
    let mut data = Vec::new();
    File::open(path)
        .map_err(error)?
        .take(limit + 1)
        .read_to_end(&mut data)
        .map_err(error)?;
    if data.len() as u64 > limit {
        return Err("too_large");
    }
    Ok(Document {
        stamp: stamp(path, digest(&data), &meta),
        data: String::from_utf8(data).map_err(|_| "invalid")?,
    })
}

#[tauri::command]
pub async fn read_document(documents: State<'_, Documents>, path: PathBuf) -> Response<Document> {
    documents.lock()?.allow_read(&path)?;
    read(&path)
}

fn fingerprint(file: &mut File) -> Response<String> {
    let mut hash = Sha256::new();
    let len = io::copy(&mut file.take(MAX_COLLECTION + 1), &mut hash).map_err(error)?;
    if len > MAX_COLLECTION {
        return Err("too_large");
    }
    Ok(format!("{:x}", hash.finalize()))
}

fn current(path: &Path) -> Response<Option<String>> {
    match regular(path) {
        Ok(_) => fingerprint(&mut File::open(path).map_err(error)?).map(Some),
        Err("missing") => Ok(None),
        Err(e) => Err(e),
    }
}

fn check_revision(path: &Path, revision: &str) -> Response<()> {
    if current(path)?.as_deref() != Some(revision) {
        return Err("stale");
    }
    Ok(())
}

// Check the destination after the potentially slow write to the same volume.
// For new files, persist_noclobber also protects a concurrent import.
fn replace(path: &Path, data: &[u8], expected: Option<&str>) -> Response<Stamp> {
    let mut tmp = NamedTempFile::new_in(path.parent().ok_or("invalid")?).map_err(error)?;
    tmp.write_all(data).map_err(error)?;
    tmp.as_file().sync_all().map_err(error)?;
    tmp.rewind().map_err(error)?;
    let revision = digest(data);
    if fingerprint(tmp.as_file_mut())? != revision {
        return Err("io");
    }
    let meta = tmp.as_file().metadata().map_err(error)?;
    if let Some(previous) = expected {
        check_revision(path, previous)?;
        if regular(path)?.permissions().readonly() {
            return Err("denied");
        }
        tmp.persist(path).map_err(|e| error(e.error))?;
    } else {
        tmp.persist_noclobber(path).map_err(|e| {
            if e.error.kind() == io::ErrorKind::AlreadyExists {
                "stale"
            } else {
                error(e.error)
            }
        })?;
    }
    Ok(stamp(path, revision, &meta))
}

fn validate(data: &str) -> Response<()> {
    if data.len() as u64 > MAX_DOCUMENT {
        return Err("too_large");
    }
    let value: serde_json::Value = serde_json::from_str(data).map_err(|_| "invalid")?;
    if value["format"] != "probenmaker"
        || !matches!(value["version"].as_u64(), Some(1..=4))
        || value["grade"] != 1
        || !value["probe"].is_object()
    {
        return Err("invalid");
    }
    Ok(())
}

// A suggested filename from the WebView can never supply a directory.
fn stem(name: &str) -> Response<String> {
    let name = name.trim();
    let base = match name.rsplit_once('.') {
        Some((base, suffix)) if suffix.eq_ignore_ascii_case(EXT) => base.trim(),
        _ => name,
    };
    let base = base.trim_end_matches(['.', ' ']);
    if base.is_empty()
        || base.chars().any(char::is_control)
        || base.contains(['/', '\\', ':', '<', '>', '|', '?', '*', '"'])
    {
        return Err("invalid");
    }
    Ok(if device_name(base) {
        format!("_{base}")
    } else {
        base.to_owned()
    })
}

async fn destination(documents: &Documents, name: &str, ext: &str) -> Response<PathBuf> {
    let file = documents
        .dialog()?
        .set_title("Speichern unter …")
        .add_filter(ext.to_uppercase(), &[ext])
        .set_file_name(name)
        .save_file()
        .await
        .ok_or("cancelled")?;
    let path = file.path();
    if !valid_path(path) || !extension(path, ext) {
        return Err("invalid");
    }
    documents
        .lock()?
        .allowed_dir(path.parent().ok_or("invalid")?)?;
    Ok(path.to_path_buf())
}

#[tauri::command]
pub async fn write_document(
    documents: State<'_, Documents>,
    db: State<'_, Database>,
    path: Option<PathBuf>,
    revision: Option<String>,
    name: String,
    data: String,
) -> Response<Stamp> {
    validate(&data)?;
    if let Some(path) = path {
        let mut library = documents.lock()?;
        library.check(&path, true)?;
        let saved = replace(
            &path,
            data.as_bytes(),
            Some(revision.as_deref().ok_or("stale")?),
        )?;
        if !path.starts_with(&library.root) {
            library.update_grants(&db, None, Some(&path));
        }
        return Ok(saved);
    }
    // A copy has no trusted revision, even if a save panel confirms an
    // existing name. Only a document opened with its revision can be replaced.
    let name = {
        let mut library = documents.lock()?;
        library.prepare_for_save()?;
        library.suggest(&name)?
    };
    let path = destination(&documents, &name, EXT).await?;
    let mut library = documents.lock()?;
    let result = save_new(&path, &data)?;
    library.update_grants(&db, None, Some(&path));
    Ok(result)
}

fn save_new(path: &Path, data: &str) -> Response<Stamp> {
    replace(path, data.as_bytes(), None).map_err(|reason| match reason {
        "stale" => "exists",
        other => other,
    })
}

impl Library {
    fn suggest(&self, name: &str) -> Response<String> {
        let base = stem(name)?;
        for i in 1..=10000 {
            let name = numbered_name(&base, i);
            if !self.root.join(&name).exists() {
                return Ok(name);
            }
        }
        Err("io")
    }

    fn rename(
        &mut self,
        db: &Database,
        path: &Path,
        revision: &str,
        name: &str,
    ) -> Response<Stamp> {
        self.check(path, true)?;
        let target = path.with_file_name(format!("{}.{EXT}", stem(name)?));
        let document = read(path)?;
        if document.stamp.revision != revision {
            return Err("stale");
        }
        if target == path {
            return Ok(document.stamp);
        }
        // std::fs::rename can overwrite a concurrently created destination.
        // Publish a verified copy without replacing any existing path, and
        // remove the source only when both still have the expected revision.
        let saved = replace(&target, document.data.as_bytes(), None)?;
        check_revision(&target, revision)?;
        check_revision(path, revision)?;
        fs::remove_file(path).map_err(error)?;
        self.update_grants(db, Some(path), Some(&target));
        Ok(saved)
    }

    fn import(&mut self, name: &str, data: &str) -> Response<Stamp> {
        validate(data)?;
        let base = stem(name)?;
        self.prepare_for_save()?;
        let rev = digest(data.as_bytes());
        for i in 1..=10000 {
            let path = self.root.join(numbered_name(&base, i));
            self.check(&path, true)?;
            match current(&path)? {
                Some(hash) if hash == rev => return Ok(stamp(&path, rev, &regular(&path)?)),
                Some(_) => continue,
                None => return replace(&path, data.as_bytes(), None),
            }
        }
        Err("io")
    }
}

fn numbered_name(base: &str, index: usize) -> String {
    if index == 1 {
        format!("{base}.{EXT}")
    } else {
        format!("{base} ({index}).{EXT}")
    }
}

#[tauri::command]
pub async fn import_document(
    documents: State<'_, Documents>,
    name: String,
    data: String,
) -> Response<Stamp> {
    documents.lock()?.import(&name, &data)
}

#[tauri::command]
pub async fn delete_document(
    documents: State<'_, Documents>,
    db: State<'_, Database>,
    path: PathBuf,
    revision: String,
) -> Response<()> {
    let mut library = documents.lock()?;
    library.check(&path, true)?;
    check_revision(&path, &revision)?;
    fs::remove_file(&path).map_err(error)?;
    library.update_grants(&db, Some(&path), None);
    Ok(())
}

#[tauri::command]
pub async fn rename_document(
    documents: State<'_, Documents>,
    db: State<'_, Database>,
    path: PathBuf,
    revision: String,
    name: String,
) -> Response<Stamp> {
    documents.lock()?.rename(&db, &path, &revision, &name)
}

#[tauri::command]
pub async fn reveal_document(documents: State<'_, Documents>, path: PathBuf) -> Response<()> {
    documents.lock()?.check(&path, true)?;
    regular(&path)?;
    #[cfg(target_os = "macos")]
    {
        let status = std::process::Command::new("/usr/bin/open")
            .arg("-R")
            .arg(path)
            .status()
            .map_err(error)?;
        if status.success() {
            Ok(())
        } else {
            Err("io")
        }
    }
    #[cfg(windows)]
    {
        let root = std::env::var_os("SystemRoot").ok_or("io")?;
        std::process::Command::new(PathBuf::from(root).join("explorer.exe"))
            .arg("/select,")
            .arg(path)
            .status()
            .map_err(error)?;
        Ok(())
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    Err("denied")
}

#[tauri::command]
pub async fn export_document(
    documents: State<'_, Documents>,
    name: String,
    data: String,
) -> Response<()> {
    let ext = ["json", "pdf", "txt"]
        .into_iter()
        .find(|ext| extension(Path::new(&name), ext))
        .ok_or("invalid")?;
    let name = stem(&name)?;
    let path = destination(&documents, &name, ext).await?;
    let bytes = STANDARD.decode(data).map_err(|_| "invalid")?;
    let _library = documents.lock()?;
    replace(&path, &bytes, current(&path)?.as_deref()).map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    const ONE: &str =
        r#"{"format":"probenmaker","version":4,"grade":1,"probe":{"title":"Über Geld"}}"#;
    const TWO: &str =
        r#"{"format":"probenmaker","version":2,"grade":1,"probe":{"title":"Rechnen"}}"#;

    #[test]
    fn copies_with_unchanged_title_cannot_replace_the_original() {
        let home = tempdir().unwrap();
        let docs = Documents::new(home.path().to_owned(), home.path().join("App"), false);
        let original = home.path().join("Über Geld.probenmaker");
        fs::write(&original, ONE).unwrap();
        let name = docs
            .lock()
            .unwrap()
            .suggest("Über Geld.probenmaker")
            .unwrap();
        assert_eq!(name, "Über Geld (2).probenmaker");
        assert_eq!(save_new(&original, TWO).err(), Some("exists"));
        let saved = save_new(&home.path().join(name), TWO).unwrap();
        assert_eq!(fs::read_to_string(original).unwrap(), ONE);
        assert_eq!(fs::read_to_string(saved.path).unwrap(), TWO);
    }

    #[test]
    fn imports_allow_one_read_and_never_grant_write_or_library_access() {
        let home = tempdir().unwrap();
        let db = Database::open(&home.path().join("test.sqlite3")).unwrap();
        let docs = Documents::new(home.path().join("Proben"), home.path().join("App"), true);
        let mut library = docs.lock().unwrap();
        let file = home.path().join("Extern.probenmaker");
        let json = home.path().join("Extern.json");
        for path in [&file, &json] {
            fs::write(path, ONE).unwrap();
            library.imports.insert(path.clone());
        }
        library.update_grants(&db, None, None);
        assert_eq!(db.setting("granted_paths").unwrap().as_deref(), Some("[]"));
        assert!(library.list().unwrap().paths.is_empty());
        for path in [&file, &json] {
            assert_eq!(library.check(path, true), Err("denied"));
            assert!(library.allow_read(path).is_ok());
            assert_eq!(library.allow_read(path), Err("denied"));
        }
    }

    #[test]
    fn metadata_failure_does_not_invalidate_a_committed_rename() {
        let home = tempdir().unwrap();
        let db = Database::open(&home.path().join("test.sqlite3")).unwrap();
        let docs = Documents::new(home.path().join("Proben"), home.path().join("App"), true);
        let file = home.path().join("Alt.probenmaker");
        let stamp = replace(&file, ONE.as_bytes(), None).unwrap();
        docs.grant(file.clone(), &db).unwrap();
        db.0.lock()
            .unwrap()
            .pragma_update(None, "query_only", true)
            .unwrap();
        let mut library = docs.lock().unwrap();
        let renamed = library.rename(&db, &file, &stamp.revision, "Neu").unwrap();
        assert!(library.list().unwrap().grant_warning);
        assert!(library.check(&renamed.path, true).is_ok());
        assert!(library.check(&file, true).is_err());
        assert_eq!(read(&renamed.path).unwrap().data, ONE);
        db.0.lock()
            .unwrap()
            .pragma_update(None, "query_only", false)
            .unwrap();
        library.update_grants(&db, None, None);
        assert!(!library.list().unwrap().grant_warning);
        let paths: Vec<PathBuf> =
            serde_json::from_str(&db.setting("granted_paths").unwrap().unwrap()).unwrap();
        assert_eq!(paths, [renamed.path]);
    }

    #[test]
    fn imports_and_renames_use_portable_filenames() {
        let home = tempdir().unwrap();
        let db = Database::open(&home.path().join("test.sqlite3")).unwrap();
        let root = home.path().join("Proben");
        let docs = Documents::new(root.clone(), home.path().join("App"), true);
        let mut library = docs.lock().unwrap();
        let file = library.import("con.Titel.probenmaker", ONE).unwrap();
        assert_eq!(file.path, root.join("_con.Titel.probenmaker"));
        let renamed = library
            .rename(&db, &file.path, &file.revision, "LPT1")
            .unwrap();
        assert_eq!(renamed.path, root.join("_LPT1.probenmaker"));
        assert_eq!(read(&renamed.path).unwrap().data, ONE);
        assert_eq!(stem("NUL").unwrap(), "_NUL");
        assert_eq!(stem("Com²").unwrap(), "_Com²");
        assert_eq!(stem("Komma").unwrap(), "Komma");
        assert!(stem("A\nB").is_err());
        assert!(library.check(&root.join("A:B.probenmaker"), true).is_err());
    }

    #[test]
    fn default_folder_is_ready_for_the_first_save_dialog() {
        let home = tempdir().unwrap();
        let root = home.path().join("Probenmaker");
        let documents = Documents::new(root.clone(), home.path().join("App"), true);
        assert!(!root.exists());
        documents.lock().unwrap().prepare_for_save().unwrap();
        assert!(root.is_dir());
        documents.lock().unwrap().prepare_for_save().unwrap();
        assert_eq!(fs::read_dir(root).unwrap().count(), 0);
    }

    #[test]
    fn external_files_survive_restart_and_rename_without_persisting_json_access() {
        let home = tempdir().unwrap();
        let root = home.path().join("Probenmaker");
        let data = home.path().join("App");
        fs::create_dir(&data).unwrap();
        let db = Database::open(&data.join("test.sqlite3")).unwrap();
        let file = home.path().join("Rechnen.probenmaker");
        let json = home.path().join("Sammlung.json");
        let docs = Documents::new(root.clone(), data.clone(), true);
        fs::write(&json, "{}").unwrap();
        docs.grant(json.clone(), &db).unwrap();
        let saved = replace(&file, ONE.as_bytes(), None).unwrap();
        docs.lock().unwrap().update_grants(&db, None, Some(&file));
        let reopened = Documents::new(root.clone(), data.clone(), true);
        reopened.restore(&db).unwrap();
        let mut library = reopened.lock().unwrap();
        assert!(library.check(&json, false).is_err());
        assert!(library.check(&file, true).is_ok());
        let renamed = library
            .rename(&db, &file, &saved.revision, "Über Geld")
            .unwrap();
        assert_eq!(renamed.path, home.path().join("Über Geld.probenmaker"));
        assert_eq!(renamed.revision, saved.revision);
        assert_eq!(read(&renamed.path).unwrap().data, ONE);
        assert!(!file.exists());
        let again = Documents::new(root, data, true);
        again.restore(&db).unwrap();
        let mut library = again.lock().unwrap();
        assert!(library.check(&file, true).is_err());
        assert_eq!(
            library.list().unwrap().paths,
            BTreeSet::from([renamed.path.clone()])
        );
        library.update_grants(&db, Some(&renamed.path), None);
        assert_eq!(db.setting("granted_paths").unwrap().as_deref(), Some("[]"));
    }

    #[test]
    fn rename_refuses_stale_revisions_existing_targets_and_other_directories() {
        let home = tempdir().unwrap();
        let db = Database::open(&home.path().join("test.sqlite3")).unwrap();
        let root = home.path().join("Proben");
        let docs = Documents::new(root.clone(), home.path().join("App"), true);
        let mut library = docs.lock().unwrap();
        let first = library.import("Eins", ONE).unwrap();
        let second = library.import("Zwei", TWO).unwrap();
        for (revision, name) in [
            (&second.revision, "Neue Probe"),
            (&first.revision, "Zwei.probenmaker"),
            (&first.revision, "../Neue Probe"),
            (&first.revision, r"..\Fremd"),
        ] {
            assert!(library.rename(&db, &first.path, revision, name).is_err());
            assert_eq!(read(&first.path).unwrap().data, ONE);
            assert_eq!(read(&second.path).unwrap().data, TWO);
            assert_eq!(library.list().unwrap().paths.len(), 2);
        }
        let renamed = library
            .rename(&db, &first.path, &first.revision, "Drei.probenmaker")
            .unwrap();
        assert_eq!(renamed.path, root.join("Drei.probenmaker"));
    }

    #[test]
    fn imports_are_repeatable_and_keep_existing_content() {
        let home = tempdir().unwrap();
        let root = home.path().join("Übungen");
        let documents = Documents::new(root.clone(), home.path().join("App"), true);
        let mut library = documents.lock().unwrap();
        assert!(!library.list().unwrap().missing);
        assert!(library.import("../Probe", ONE).is_err());
        assert!(library.import("A", "{}").is_err());
        assert!(!root.exists());
        let first = library.import("Probe.probenmaker", ONE).unwrap();
        let second = library.import("Probe", TWO).unwrap();
        assert_eq!(first.path, root.join("Probe.probenmaker"));
        assert_eq!(second.path, root.join("Probe (2).probenmaker"));
        assert_eq!(library.import("Probe", TWO).unwrap().path, second.path);
        assert_eq!(library.list().unwrap().paths.len(), 2);
        let document = read(&first.path).unwrap();
        assert_eq!(document.stamp.revision, first.revision);
        assert_eq!(document.data, ONE);
        assert_eq!(read(&second.path).unwrap().data, TWO);
    }

    #[test]
    fn stale_writes_and_deleted_files_are_never_replaced() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("A.probenmaker");
        let old = replace(&path, ONE.as_bytes(), None).unwrap();
        let new = replace(&path, TWO.as_bytes(), Some(&old.revision)).unwrap();
        assert_ne!(old.revision, new.revision);
        assert_eq!(
            replace(&path, ONE.as_bytes(), Some(&old.revision)).err(),
            Some("stale")
        );
        assert_eq!(replace(&path, ONE.as_bytes(), None).err(), Some("stale"));
        assert_eq!(fs::read_to_string(&path).unwrap(), TWO);
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
        fs::remove_file(&path).unwrap();
        assert_eq!(
            replace(&path, ONE.as_bytes(), Some(&new.revision)).err(),
            Some("stale")
        );
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
    }

    #[test]
    fn scan_respects_folder_boundaries_and_grants() {
        let home = tempdir().unwrap();
        let root = home.path().join("Schule");
        let nested = root.join("1. Klasse");
        fs::create_dir_all(&nested).unwrap();
        let inside = nested.join("Rechnen.probenmaker");
        let outside = home.path().join("Weitere Probe.probenmaker");
        let json = root.join("Aufgaben.json");
        for path in [&inside, &outside, &json] {
            fs::write(path, ONE).unwrap();
        }
        let documents = Documents::new(root.clone(), home.path().join("App"), false);
        {
            let library = documents.lock().unwrap();
            assert!(library.check(&inside, true).is_ok());
            assert!(library.check(&outside, false).is_err());
            assert!(library.check(&json, false).is_err());
            assert!(library
                .check(&root.join("../Andere.probenmaker"), true)
                .is_err());
            assert_eq!(
                library.list().unwrap().paths,
                BTreeSet::from([inside.clone()])
            );
        }
        let db = Database::open(&home.path().join("test.sqlite3")).unwrap();
        documents.grant(outside.clone(), &db).unwrap();
        let mut library = documents.lock().unwrap();
        library.grants.insert(json.clone());
        assert!(library.check(&outside, false).is_ok());
        assert!(library.check(&json, false).is_ok());
        assert!(library.check(&json, true).is_err());
        assert_eq!(
            library.list().unwrap().paths,
            BTreeSet::from([inside, outside.clone()])
        );
        let detached = home.path().join("Ausgehängt");
        fs::rename(&root, &detached).unwrap();
        let listing = library.list().unwrap();
        assert!(listing.missing);
        assert_eq!(library.import("A", ONE).err(), Some("missing"));
        assert!(!root.exists());
        assert_eq!(listing.paths, BTreeSet::from([outside]));
        fs::rename(&detached, &root).unwrap();
        assert_eq!(library.list().unwrap().paths.len(), 2);
    }

    #[cfg(unix)]
    #[test]
    fn symbolic_links_neither_escape_nor_loop() {
        use std::os::unix::fs::symlink;
        let home = tempdir().unwrap();
        let root = home.path().join("Ordner");
        fs::create_dir(&root).unwrap();
        let outside = home.path().join("A.probenmaker");
        fs::write(&outside, ONE).unwrap();
        symlink(home.path(), root.join("Zurück")).unwrap();
        symlink(&outside, root.join("Link.probenmaker")).unwrap();
        let documents = Documents::new(root.clone(), home.path().join("App"), false);
        let mut library = documents.lock().unwrap();
        assert!(library.list().unwrap().paths.is_empty());
        assert!(library
            .check(&root.join("Zurück/A.probenmaker"), false)
            .is_err());
        assert!(library.import("Link", TWO).is_err());
        assert_eq!(fs::read_to_string(outside).unwrap(), ONE);
    }

    #[test]
    fn app_storage_is_excluded_even_when_a_parent_folder_is_selected() {
        let home = tempdir().unwrap();
        let data = home.path().join("App");
        fs::create_dir(&data).unwrap();
        let nested = data.join("Privat.probenmaker");
        fs::write(&nested, ONE).unwrap();
        let db = Database::open(&data.join("test.sqlite3")).unwrap();
        let documents = Documents::new(home.path().into(), data, false);
        assert_eq!(documents.grant(nested.clone(), &db), Err("denied"));
        let library = documents.lock().unwrap();
        assert!(library.list().unwrap().paths.is_empty());
        assert_eq!(library.check(&nested, false), Err("denied"));
        assert_eq!(library.check(&nested, true), Err("denied"));
    }

    #[test]
    fn wrong_encoding_and_oversize_documents_fail_early() {
        let home = tempdir().unwrap();
        for (name, limit) in [("A.probenmaker", MAX_DOCUMENT), ("B.json", MAX_COLLECTION)] {
            let path = home.path().join(name);
            fs::write(&path, [0xff]).unwrap();
            assert_eq!(read(&path).err(), Some("invalid"));
            File::create(&path).unwrap().set_len(limit + 1).unwrap();
            assert_eq!(read(&path).err(), Some("too_large"));
        }
    }
}
