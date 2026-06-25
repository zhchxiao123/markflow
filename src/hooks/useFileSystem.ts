import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { useFileStore } from "../store/fileStore";
import { useSettingsStore } from "../store/settingsStore";
import type { FileEntry } from "../types";

export function useFileSystem() {
  const { openFile, updateContent, markSaved, setVaultEntries } = useFileStore();
  const { setVaultPath, addRecentFile, vaultPath } = useSettingsStore();

  async function openVault() {
    const selected = await open({ directory: true, multiple: false });
    if (!selected || typeof selected !== "string") return;
    setVaultPath(selected);
    await refreshVault(selected);
  }

  async function refreshVault(vaultPath: string) {
    try {
      const entries = await invoke<FileEntry[]>("list_directory", { path: vaultPath });
      setVaultEntries(entries);
    } catch (e) {
      console.error("list_directory failed:", e);
    }
  }

  async function openFileByPath(path: string) {
    try {
      const content = await invoke<string>("read_file", { path });
      openFile(path, content);
      addRecentFile(path);
    } catch (e) {
      console.error("read_file failed:", e);
    }
  }

  async function saveFile(path: string, content: string) {
    try {
      await invoke("write_file", { path, content });
      markSaved();
    } catch (e) {
      console.error("write_file failed:", e);
    }
  }

  async function createNewFile(dirPath: string, name: string): Promise<string> {
    const path = `${dirPath}/${name.endsWith(".md") ? name : name + ".md"}`;
    await invoke("create_file", { path });
    openFile(path, "");
    return path;
  }

  async function deleteEntry(path: string) {
    await invoke("delete_file", { path });
  }

  async function renameEntry(oldPath: string, newPath: string) {
    await invoke("rename_file", { oldPath, newPath });
  }

  async function openDailyNote() {
    if (!vaultPath) { await openVault(); return; }
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const dir = `${vaultPath}/journal`;
    const path = `${dir}/${date}.md`;
    try {
      await invoke("create_dir", { path: dir });
      // Check if file exists; create with template if not
      let content: string;
      try {
        content = await invoke<string>("read_file", { path });
      } catch {
        const template = `# ${date}\n\n`;
        await invoke("write_file", { path, content: template });
        content = template;
      }
      openFile(path, content);
      addRecentFile(path);
      await refreshVault(vaultPath);
    } catch (e) {
      console.error("openDailyNote failed:", e);
    }
  }

  async function openWikiLink(target: string) {
    if (!vaultPath) return;
    const fileName = target.endsWith(".md") ? target : `${target}.md`;
    // Search for the file recursively
    try {
      type FE = { name: string; path: string; is_dir: boolean };
      const files = await invoke<FE[]>("list_files_recursive", { path: vaultPath });
      const match = files.find(
        (f) => f.name === fileName || f.name === target
      );
      if (match) {
        await openFileByPath(match.path);
      } else {
        // Create new file at vault root
        if (!window.confirm(`"${target}" not found. Create it?`)) return;
        const newPath = `${vaultPath}/${fileName}`;
        await invoke("write_file", { path: newPath, content: `# ${target}\n\n` });
        openFile(newPath, `# ${target}\n\n`);
        addRecentFile(newPath);
        await refreshVault(vaultPath);
      }
    } catch (e) {
      console.error("openWikiLink failed:", e);
    }
  }

  return {
    openVault,
    refreshVault,
    openFileByPath,
    saveFile,
    createNewFile,
    deleteEntry,
    renameEntry,
    updateContent,
    openDailyNote,
    openWikiLink,
  };
}
