import { useState, useRef, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useFileStore } from "../store/fileStore";
import { useSettingsStore } from "../store/settingsStore";
import { useFileSystem } from "../hooks/useFileSystem";
import { SearchPanel } from "./SearchPanel";
import type { FileEntry } from "../types";

type SidebarTab = "files" | "search" | "tags";

interface TagEntry {
  tag: string;
  count: number;
  files: string[];
}

interface SidebarProps {
  width: number;
}

const TABS: { id: SidebarTab; icon: string; label: string }[] = [
  { id: "files", icon: "≡", label: "Files" },
  { id: "search", icon: "⌕", label: "Search" },
  { id: "tags", icon: "#", label: "Tags" },
];

export function Sidebar({ width }: SidebarProps) {
  const { vaultEntries, currentFilePath } = useFileStore();
  const { vaultPath } = useSettingsStore();
  const { openVault, refreshVault, openFileByPath, createNewFile, openDailyNote } = useFileSystem();

  const [activeTab, setActiveTab] = useState<SidebarTab>("files");

  // Inline creation (replaces window.prompt)
  const [creating, setCreating] = useState<"file" | "folder" | null>(null);
  const [createName, setCreateName] = useState("");
  const createRef = useRef<HTMLInputElement>(null);

  // Tags tab state
  const [tagEntries, setTagEntries] = useState<TagEntry[]>([]);
  const [tagsLoading, setTagsLoading] = useState(false);
  const [expandedTag, setExpandedTag] = useState<string | null>(null);

  useEffect(() => {
    if (creating) createRef.current?.focus();
  }, [creating]);

  async function handleTabClick(tab: SidebarTab) {
    setActiveTab(tab);
    if (tab === "tags" && vaultPath) {
      loadTags();
    }
  }

  async function loadTags() {
    if (!vaultPath) return;
    setTagsLoading(true);
    try {
      const entries = await invoke<TagEntry[]>("scan_tags", { vaultPath });
      setTagEntries(entries);
    } catch (e) {
      console.error("scan_tags failed:", e);
    } finally {
      setTagsLoading(false);
    }
  }

  async function handleCreateCommit() {
    const name = createName.trim();
    const type = creating;
    setCreating(null);
    setCreateName("");
    if (!name || !vaultPath) return;
    if (type === "file") {
      await createNewFile(vaultPath, name);
      await refreshVault(vaultPath);
    } else if (type === "folder") {
      await invoke("create_dir", { path: `${vaultPath}/${name}` });
      await refreshVault(vaultPath);
    }
  }

  function startCreating(type: "file" | "folder") {
    if (!vaultPath) { openVault(); return; }
    setCreating(type);
    setCreateName("");
  }

  return (
    <aside className="sidebar" style={{ width, minWidth: width, maxWidth: width }}>
      {/* ── Tab strip ── */}
      <div className="sidebar-tab-strip">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`sidebar-tab-btn ${activeTab === t.id ? "active" : ""}`}
            onClick={() => handleTabClick(t.id)}
            title={t.label}
          >
            <span className="sidebar-tab-icon">{t.icon}</span>
            <span className="sidebar-tab-label">{t.label}</span>
          </button>
        ))}
      </div>

      {/* ── Files tab ── */}
      {activeTab === "files" && (
        <>
          <div className="sidebar-tab-header">
            <span
              className="vault-name"
              title={vaultPath || ""}
              onClick={!vaultPath ? openVault : undefined}
              style={!vaultPath ? { cursor: "pointer" } : undefined}
            >
              {vaultPath ? vaultPath.split("/").pop() : "Open a folder…"}
            </span>
            <div className="sidebar-actions">
              <button className="icon-btn" title="New file" onClick={() => startCreating("file")}>+</button>
              <button className="icon-btn" title="New folder" onClick={() => startCreating("folder")}>⊕</button>
              <button className="icon-btn" title="Daily note" onClick={openDailyNote}>◷</button>
              <button className="icon-btn" title="Refresh" onClick={() => vaultPath && refreshVault(vaultPath)}>↺</button>
              <button className="icon-btn" title="Open vault" onClick={openVault}>⊞</button>
            </div>
          </div>

          <div className="file-tree">
            {creating && (
              <div className="file-node creating">
                <span className="file-dot">{creating === "folder" ? "▸" : "·"}</span>
                <input
                  ref={createRef}
                  className="rename-input"
                  value={createName}
                  placeholder={creating === "file" ? "filename.md" : "folder name"}
                  onChange={(e) => setCreateName(e.target.value)}
                  onBlur={handleCreateCommit}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") { e.preventDefault(); handleCreateCommit(); }
                    if (e.key === "Escape") { setCreating(null); setCreateName(""); }
                    e.stopPropagation();
                  }}
                  onClick={(e) => e.stopPropagation()}
                />
              </div>
            )}

            {vaultEntries.length === 0 ? (
              <div className="empty-vault" onClick={openVault}>
                <p>Click to open a folder</p>
              </div>
            ) : (
              vaultEntries.map((entry) => (
                <FileNode
                  key={entry.path}
                  entry={entry}
                  depth={0}
                  currentPath={currentFilePath}
                  onOpen={openFileByPath}
                  onRefreshParent={() => vaultPath && refreshVault(vaultPath)}
                />
              ))
            )}
          </div>
        </>
      )}

      {/* ── Search tab ── */}
      {activeTab === "search" && (
        <>
          <div className="sidebar-tab-header">
            <span className="sidebar-tab-title">Search vault</span>
          </div>
          <SearchPanel onClose={() => setActiveTab("files")} />
        </>
      )}

      {/* ── Tags tab ── */}
      {activeTab === "tags" && (
        <>
          <div className="sidebar-tab-header">
            <span className="sidebar-tab-title">
              {tagEntries.length > 0 ? `${tagEntries.length} tags` : "Tags"}
            </span>
            <button
              className="icon-btn"
              title="Refresh tags"
              onClick={loadTags}
            >
              ↺
            </button>
          </div>

          <div className="tags-panel-content">
            {!vaultPath && (
              <div className="empty-vault" onClick={openVault}>
                <p>Open a folder first</p>
              </div>
            )}
            {vaultPath && tagsLoading && (
              <div className="tags-loading">Scanning vault…</div>
            )}
            {vaultPath && !tagsLoading && tagEntries.length === 0 && (
              <div className="tags-empty">
                <p>No tags found.</p>
                <p className="tags-empty-hint">Use #tag in your notes to add tags.</p>
              </div>
            )}
            {tagEntries.map((entry) => (
              <div key={entry.tag} className="tag-group">
                <button
                  className={`tag-group-header ${expandedTag === entry.tag ? "expanded" : ""}`}
                  onClick={() => setExpandedTag(expandedTag === entry.tag ? null : entry.tag)}
                >
                  <span className="tag-group-name">{entry.tag}</span>
                  <span className="tag-group-count">{entry.count}</span>
                  <span className="tag-group-chevron">{expandedTag === entry.tag ? "▾" : "▸"}</span>
                </button>
                {expandedTag === entry.tag && (
                  <div className="tag-group-files">
                    {entry.files.map((filePath) => {
                      const name = filePath.split("/").pop() ?? filePath;
                      return (
                        <button
                          key={filePath}
                          className={`tag-file-item ${currentFilePath === filePath ? "active" : ""}`}
                          onClick={() => openFileByPath(filePath)}
                          title={filePath}
                        >
                          <span className="tag-file-dot">·</span>
                          <span className="tag-file-name">{name.replace(/\.md$/, "")}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}

// ── FileNode ─────────────────────────────────────────────────────────────────

interface FileNodeProps {
  entry: FileEntry;
  depth: number;
  currentPath: string | null;
  onOpen: (path: string) => void;
  onRefreshParent: () => void;
}

function FileNode({ entry, depth, currentPath, onOpen, onRefreshParent }: FileNodeProps) {
  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState<FileEntry[]>([]);
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(entry.name);
  const renameRef = useRef<HTMLInputElement>(null);

  const [creatingChild, setCreatingChild] = useState(false);
  const [childName, setChildName] = useState("");
  const childCreateRef = useRef<HTMLInputElement>(null);

  const { createNewFile, renameEntry } = useFileSystem();

  useEffect(() => {
    if (renaming) renameRef.current?.select();
  }, [renaming]);

  useEffect(() => {
    if (creatingChild) childCreateRef.current?.focus();
  }, [creatingChild]);

  async function loadChildren() {
    const entries = await invoke<FileEntry[]>("list_directory", { path: entry.path });
    setChildren(entries);
  }

  async function handleToggle() {
    if (!entry.is_dir) { onOpen(entry.path); return; }
    if (!expanded) await loadChildren();
    setExpanded(!expanded);
  }

  async function handleNewFileInDir(e: React.MouseEvent) {
    e.stopPropagation();
    if (!expanded) {
      await loadChildren();
      setExpanded(true);
    }
    setCreatingChild(true);
    setChildName("");
  }

  async function handleChildCreateCommit() {
    const name = childName.trim();
    setCreatingChild(false);
    setChildName("");
    if (!name) return;
    await createNewFile(entry.path, name);
    await loadChildren();
  }

  async function handleRenameCommit() {
    const newName = renameValue.trim();
    setRenaming(false);
    if (!newName || newName === entry.name) return;
    const dir = entry.path.substring(0, entry.path.lastIndexOf("/"));
    await renameEntry(entry.path, `${dir}/${newName}`);
    onRefreshParent();
  }

  async function handleDelete(e: React.MouseEvent) {
    e.stopPropagation();
    if (!window.confirm(`Delete "${entry.name}"?`)) return;
    await invoke("delete_file", { path: entry.path });
    onRefreshParent();
  }

  const isActive = currentPath === entry.path;
  const icon = entry.is_dir ? (expanded ? "▾" : "▸") : "";

  return (
    <div>
      <div
        className={`file-node ${isActive ? "active" : ""}`}
        style={{ paddingLeft: `${10 + depth * 14}px` }}
        onClick={renaming ? undefined : handleToggle}
        onDoubleClick={(e) => { e.stopPropagation(); setRenaming(true); setRenameValue(entry.name); }}
      >
        {icon ? <span className="file-icon">{icon}</span> : <span className="file-dot">·</span>}

        {renaming ? (
          <input
            ref={renameRef}
            className="rename-input"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onBlur={handleRenameCommit}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleRenameCommit();
              if (e.key === "Escape") { setRenaming(false); setRenameValue(entry.name); }
              e.stopPropagation();
            }}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <span className="file-name">{entry.name}</span>
        )}

        <div className="file-actions">
          {entry.is_dir && (
            <button className="icon-btn inline" onClick={handleNewFileInDir} title="New file here">+</button>
          )}
          <button className="icon-btn inline danger" onClick={handleDelete} title="Delete">✕</button>
        </div>
      </div>

      {expanded && (
        <>
          {children.map((child) => (
            <FileNode
              key={child.path}
              entry={child}
              depth={depth + 1}
              currentPath={currentPath}
              onOpen={onOpen}
              onRefreshParent={loadChildren}
            />
          ))}
          {creatingChild && (
            <div className="file-node creating" style={{ paddingLeft: `${10 + (depth + 1) * 14}px` }}>
              <span className="file-dot">·</span>
              <input
                ref={childCreateRef}
                className="rename-input"
                value={childName}
                placeholder="filename.md"
                onChange={(e) => setChildName(e.target.value)}
                onBlur={handleChildCreateCommit}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { e.preventDefault(); handleChildCreateCommit(); }
                  if (e.key === "Escape") { setCreatingChild(false); setChildName(""); }
                  e.stopPropagation();
                }}
                onClick={(e) => e.stopPropagation()}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
