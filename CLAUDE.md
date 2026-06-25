# Markflow — Claude Code Guidelines

## Project Overview

A Markdown editor built with Tauri 2 (Rust) + React + TypeScript + Milkdown.
MIT license. Desktop-only: Mac, Windows, Linux.

## Dev Environment

**Split setup: container dev, Mac runtime.**

- Code is written and edited inside a Linux (x86_64) container.
- The app is compiled and run on the developer's macOS (Apple Silicon) machine.
- `node_modules` and `src-tauri/target` are shared via volume mount.

## CRITICAL: Never run `npm install` in the container

Native binaries inside `node_modules` (e.g. `@tauri-apps/cli-darwin-arm64`) are
platform-specific. Installing packages in the Linux container overwrites Mac binaries
and breaks `npm run tauri dev` on the host.

**What to do instead:**
- To add a dependency: edit `package.json` (add to `dependencies` or `devDependencies`).
- Tell the user to run `npm install` on their Mac.
- To check if a package exists: use `ls node_modules/<package>` — do NOT run `npm install`.

**Same rule for Cargo:** never run `cargo build` or `cargo check` in the container.
Rust compiles for the host platform. Only edit `Cargo.toml` and `.rs` files;
the user runs `cargo` / `npm run tauri dev` on their Mac.

## Project Structure

```
markflow/
├── src/                        # React frontend
│   ├── components/
│   │   ├── Editor.tsx          # Milkdown WYSIWYG editor (remounts on file switch via key prop)
│   │   ├── Sidebar.tsx         # File tree, vault open/new file
│   │   ├── Toolbar.tsx         # Formatting toolbar (calls Milkdown commands)
│   │   ├── StatusBar.tsx       # Word/char/line count, read time
│   │   ├── CommandBar.tsx      # AI command overlay (⌘K), streaming output
│   │   └── Settings.tsx        # API key, model, theme
│   ├── hooks/
│   │   ├── useAI.ts            # Claude API + Ollama streaming (SSE)
│   │   └── useFileSystem.ts    # Tauri fs commands wrapper
│   ├── store/
│   │   ├── fileStore.ts        # Current file path, content, dirty state (Zustand)
│   │   └── settingsStore.ts    # API key, model, theme (Zustand + localStorage)
│   ├── types/index.ts
│   └── styles/globals.css
├── src-tauri/
│   ├── src/lib.rs              # Tauri commands: read/write file, list_directory, etc.
│   ├── capabilities/default.json  # Tauri v2 permission grants
│   ├── Cargo.toml
│   └── tauri.conf.json
└── package.json
```

## Key Design Decisions

- **File switching**: `<MilkdownProvider key={currentFilePath}>` forces full remount — Milkdown doesn't support imperative content updates.
- **AI**: Users bring their own API key (stored in localStorage via Zustand persist). Supports Claude API and Ollama (local).
- **Permissions**: Tauri v2 uses `capabilities/default.json` for fs/dialog permissions. The `plugins.fs` section in `tauri.conf.json` only accepts `requireLiteralLeadingDot`.
- **GFM**: Uses `@milkdown/preset-gfm` (tables, task lists, strikethrough). Code highlighting via `@milkdown/plugin-prism` + `refractor/all`.

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| ⌘S | Save file |
| ⌘K | Open AI command bar |
| ⌘, | Open settings |
| ⌘P | Quick file switcher |
| ⌘⇧F | Toggle focus mode |
| ⌘⇧C | Toggle AI chat sidebar |
| Esc | Close overlay / exit focus mode |

## Adding Dependencies

1. Edit `package.json` manually.
2. For Rust crates: edit `src-tauri/Cargo.toml`.
3. Tell the user: "Run `npm install` on your Mac to pick up the new packages."
