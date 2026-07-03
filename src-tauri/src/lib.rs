use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use tauri::{Emitter, Manager};

#[derive(Serialize, Deserialize, Debug)]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub children: Option<Vec<FileEntry>>,
}

#[tauri::command]
fn read_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_file(path: String, content: String) -> Result<(), String> {
    if let Some(parent) = Path::new(&path).parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&path, content).map_err(|e| e.to_string())
}

#[tauri::command]
fn list_directory(path: String) -> Result<Vec<FileEntry>, String> {
    let entries = fs::read_dir(&path).map_err(|e| e.to_string())?;
    let mut result: Vec<FileEntry> = entries
        .filter_map(|entry| {
            let entry = entry.ok()?;
            let metadata = entry.metadata().ok()?;
            let name = entry.file_name().to_string_lossy().to_string();
            // skip hidden files
            if name.starts_with('.') {
                return None;
            }
            Some(FileEntry {
                name,
                path: entry.path().to_string_lossy().to_string(),
                is_dir: metadata.is_dir(),
                children: None,
            })
        })
        .collect();

    result.sort_by(|a, b| match (a.is_dir, b.is_dir) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
    });

    Ok(result)
}

#[tauri::command]
fn create_file(path: String) -> Result<(), String> {
    fs::write(&path, "").map_err(|e| e.to_string())
}

#[tauri::command]
fn create_dir(path: String) -> Result<(), String> {
    fs::create_dir_all(&path).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_file(path: String) -> Result<(), String> {
    let p = Path::new(&path);
    if p.is_dir() {
        fs::remove_dir_all(&path).map_err(|e| e.to_string())
    } else {
        fs::remove_file(&path).map_err(|e| e.to_string())
    }
}

#[tauri::command]
fn rename_file(old_path: String, new_path: String) -> Result<(), String> {
    fs::rename(&old_path, &new_path).map_err(|e| e.to_string())
}

#[tauri::command]
fn list_files_recursive(path: String) -> Result<Vec<FileEntry>, String> {
    let mut result = Vec::new();
    collect_md_files(Path::new(&path), &mut result)?;
    result.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(result)
}

fn collect_md_files(dir: &Path, result: &mut Vec<FileEntry>) -> Result<(), String> {
    let entries = match fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return Ok(()),
    };
    for entry in entries.filter_map(|e| e.ok()) {
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        let path_str = entry.path().to_string_lossy().to_string();
        let Ok(metadata) = entry.metadata() else { continue };
        if metadata.is_dir() {
            collect_md_files(&entry.path(), result)?;
        } else if name.ends_with(".md") {
            result.push(FileEntry {
                name,
                path: path_str,
                is_dir: false,
                children: None,
            });
        }
    }
    Ok(())
}

#[derive(Serialize, Deserialize, Debug)]
pub struct SearchResult {
    pub path: String,
    pub line_number: usize,
    pub preview: String,
}

#[tauri::command]
fn search_vault(query: String, vault_path: String) -> Result<Vec<SearchResult>, String> {
    let mut results = Vec::new();
    let q = query.to_lowercase();
    collect_search_results(Path::new(&vault_path), &q, &mut results);
    results.truncate(50);
    Ok(results)
}

fn collect_search_results(dir: &Path, query: &str, results: &mut Vec<SearchResult>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.filter_map(|e| e.ok()) {
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') { continue; }
        let Ok(metadata) = entry.metadata() else { continue };
        if metadata.is_dir() {
            collect_search_results(&entry.path(), query, results);
        } else if name.ends_with(".md") {
            let path_str = entry.path().to_string_lossy().to_string();
            if let Ok(content) = fs::read_to_string(&path_str) {
                for (i, line) in content.lines().enumerate() {
                    if line.to_lowercase().contains(query) {
                        results.push(SearchResult {
                            path: path_str.clone(),
                            line_number: i + 1,
                            preview: line.trim().chars().take(120).collect(),
                        });
                        if results.len() >= 50 { return; }
                    }
                }
            }
        }
    }
}

#[derive(Serialize, Deserialize, Debug)]
pub struct VersionEntry {
    pub timestamp: String,
    pub path: String,
    pub size: u64,
}

#[tauri::command]
fn save_version(file_path: String, content: String, vault_path: String) -> Result<(), String> {
    let rel = Path::new(&file_path)
        .strip_prefix(&vault_path)
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|_| Path::new(&file_path).file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "unknown.md".to_string()));

    let history_dir = Path::new(&vault_path)
        .join(".markflow")
        .join("history")
        .join(rel.trim_start_matches('/'));

    fs::create_dir_all(&history_dir).map_err(|e| e.to_string())?;

    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    let snapshot_path = history_dir.join(format!("{}.md", now));
    fs::write(&snapshot_path, &content).map_err(|e| e.to_string())
}

#[tauri::command]
fn list_versions(file_path: String, vault_path: String) -> Result<Vec<VersionEntry>, String> {
    let rel = Path::new(&file_path)
        .strip_prefix(&vault_path)
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|_| Path::new(&file_path).file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "unknown.md".to_string()));

    let history_dir = Path::new(&vault_path)
        .join(".markflow")
        .join("history")
        .join(rel.trim_start_matches('/'));

    if !history_dir.exists() {
        return Ok(vec![]);
    }

    let mut entries: Vec<VersionEntry> = fs::read_dir(&history_dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            let ts = name.trim_end_matches(".md").parse::<u64>().ok()?;
            let size = e.metadata().ok()?.len();
            // Format timestamp as human-readable
            let label = format_timestamp(ts);
            Some(VersionEntry {
                timestamp: label,
                path: e.path().to_string_lossy().to_string(),
                size,
            })
        })
        .collect();

    entries.sort_by(|a, b| b.timestamp.cmp(&a.timestamp));
    entries.truncate(50);
    Ok(entries)
}

fn format_timestamp(secs: u64) -> String {
    secs.to_string()
}

// ── Tag scanning ──────────────────────────────────────────────────────────────

#[derive(Serialize, Deserialize, Debug)]
pub struct TagEntry {
    pub tag: String,
    pub count: usize,
    pub files: Vec<String>,
}

#[tauri::command]
fn scan_tags(vault_path: String) -> Result<Vec<TagEntry>, String> {
    let mut map: std::collections::HashMap<String, Vec<String>> = std::collections::HashMap::new();
    scan_tags_recursive(Path::new(&vault_path), &mut map);

    let mut entries: Vec<TagEntry> = map
        .into_iter()
        .map(|(tag, files)| {
            let count = files.len();
            TagEntry { tag, count, files }
        })
        .collect();

    // Sort: highest count first, then alphabetically
    entries.sort_by(|a, b| b.count.cmp(&a.count).then(a.tag.cmp(&b.tag)));
    Ok(entries)
}

fn scan_tags_recursive(
    dir: &Path,
    map: &mut std::collections::HashMap<String, Vec<String>>,
) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.filter_map(|e| e.ok()) {
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') { continue; }
        let Ok(meta) = entry.metadata() else { continue };
        if meta.is_dir() {
            scan_tags_recursive(&entry.path(), map);
        } else if name.ends_with(".md") {
            let path_str = entry.path().to_string_lossy().to_string();
            if let Ok(content) = fs::read_to_string(&path_str) {
                for tag in extract_tags_from_content(&content) {
                    map.entry(tag).or_default().push(path_str.clone());
                }
            }
        }
    }
}

fn extract_tags_from_content(content: &str) -> std::collections::HashSet<String> {
    let mut tags = std::collections::HashSet::new();
    let mut in_code_block = false;

    for line in content.lines() {
        let trimmed = line.trim_start();
        // Toggle code fence state
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_code_block = !in_code_block;
            continue;
        }
        if in_code_block { continue; }
        // Skip ATX headings — a lone # at start is a heading, not a tag
        if trimmed.starts_with('#') && !trimmed.starts_with("##") {
            // h1 — could still have tags after the heading text, fall through
        }

        let chars: Vec<char> = line.chars().collect();
        let mut i = 0;
        while i < chars.len() {
            if chars[i] == '#' {
                // Must be preceded by whitespace or be the first char
                let preceded_ok = i == 0
                    || chars[i - 1] == ' '
                    || chars[i - 1] == '\t'
                    || chars[i - 1] == '('
                    || chars[i - 1] == '[';
                // Next char must be a letter/digit (not another # which makes a heading)
                let next_is_word = i + 1 < chars.len()
                    && chars[i + 1] != '#'
                    && (chars[i + 1].is_alphabetic() || chars[i + 1] == '_');

                if preceded_ok && next_is_word {
                    let mut end = i + 1;
                    while end < chars.len()
                        && (chars[end].is_alphanumeric()
                            || chars[end] == '-'
                            || chars[end] == '_')
                    {
                        end += 1;
                    }
                    if end > i + 1 {
                        let tag: String = std::iter::once('#')
                            .chain(chars[i + 1..end].iter().copied())
                            .collect();
                        tags.insert(tag);
                    }
                    i = end;
                    continue;
                }
            }
            i += 1;
        }
    }
    tags
}

fn is_md(path: &str) -> bool {
    path.ends_with(".md") || path.ends_with(".markdown")
}

// Holds the file path passed at cold launch so the frontend can fetch it after mounting.
struct PendingFile(std::sync::Mutex<Option<String>>);

#[tauri::command]
fn get_startup_file(state: tauri::State<'_, PendingFile>) -> Option<String> {
    state.0.lock().unwrap().take()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(PendingFile(std::sync::Mutex::new(None)))
        .setup(|app| {
            // Windows / Linux: file path arrives as a CLI argument
            let args: Vec<String> = std::env::args().skip(1).collect();
            if let Some(arg) = args.into_iter().find(|a| is_md(a) && Path::new(a).exists()) {
                // Store for the frontend to retrieve on mount (cold-launch safety net)
                *app.state::<PendingFile>().0.lock().unwrap() = Some(arg.clone());
                // Also emit with a delay for belt-and-suspenders
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(500));
                    let _ = handle.emit("open-file", arg);
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            read_file,
            write_file,
            list_directory,
            create_file,
            create_dir,
            delete_file,
            rename_file,
            list_files_recursive,
            search_vault,
            save_version,
            list_versions,
            scan_tags,
            get_startup_file,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            // macOS only: files opened via Finder / "Open With" arrive as Apple Events
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = event {
                for url in urls {
                    if url.scheme() == "file" {
                        // to_file_path() correctly decodes percent-encoded Unicode paths;
                        // url.path() would leave them encoded and the read_file command would fail.
                        if let Ok(file_path) = url.to_file_path() {
                            let path = file_path.to_string_lossy().to_string();
                            if is_md(&path) {
                                // Store for cold-launch retrieval by the frontend
                                if let Some(state) = app_handle.try_state::<PendingFile>() {
                                    *state.0.lock().unwrap() = Some(path.clone());
                                }
                                // Emit for the hot-launch case (webview already loaded)
                                let handle = app_handle.clone();
                                std::thread::spawn(move || {
                                    std::thread::sleep(std::time::Duration::from_millis(500));
                                    let _ = handle.emit("open-file", path);
                                });
                            }
                        }
                    }
                }
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app_handle, event);
        });
}
