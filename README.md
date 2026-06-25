# Markflow

A clean, fast Markdown editor with AI assistance. Built with Tauri 2, React, and TypeScript.

## Features

- WYSIWYG Markdown editing powered by [Milkdown](https://milkdown.dev)
- Sidebar file tree with vault-style folder management
- AI command bar (⌘K) — supports Claude API and Ollama (local)
- Syntax highlighting for code blocks
- GFM support: tables, task lists, strikethrough
- Word / character / line count status bar
- Focus mode

## Download

Pre-built installers for macOS, Windows, and Linux are available on the [Releases](../../releases) page.

| Platform | Format |
|----------|--------|
| macOS (Apple Silicon) | `.dmg` |
| macOS (Intel) | `.dmg` |
| Windows | `.msi` |
| Linux | `.deb`, `.AppImage` |

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| ⌘S | Save file |
| ⌘K | Open AI command bar |
| ⌘, | Open settings |
| ⌘P | Quick file switcher |
| ⌘⇧F | Toggle focus mode |
| Esc | Close overlay / exit focus mode |

## AI Setup

Open Settings (⌘,) and enter your API key:

- **Claude**: get a key at [console.anthropic.com](https://console.anthropic.com)
- **Ollama**: run Ollama locally and set the base URL to `http://localhost:11434`

## Development

### Prerequisites

- [Rust](https://rustup.rs/) stable
- [Node.js](https://nodejs.org/) LTS
- Platform-specific Tauri dependencies — see the [Tauri docs](https://tauri.app/start/prerequisites/)

### Getting started

```bash
npm install
npm run tauri dev
```

### Build a release

```bash
npm run tauri build
```

## License

MIT
