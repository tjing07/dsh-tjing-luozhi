# 落纸 (dsh-tjing-luozhi)

Write Markdown in DSH, then typeset, illustrate, deck, research, and dispatch agents — one workbench.

## v2 Workbench

Five modules switch from the left icon rail; the skin menu (top right) swaps six design languages live:

| Module | What it does |
|---|---|
| **Write** | Three columns: post list / live-preview editor / inspector. Autosave 0.8s after typing; editor never remounts on id change. Inspector holds AI tools and image-slot planning |
| **Deck** | Markdown structure becomes a slide outline (title/section/bullets/quote/code/table), filmstrip per-slide preview, eight themes, exports a standalone HTML deck |
| **Gallery** | Plans cover + inline slots from your headings, four visual styles re-derive prompts, one click inserts into the article |
| **Research** | Topic outlines, viral-article teardowns, idea inbox promotion — all output lands in the library |
| **Agents** | Task ledger + dispatch prompts: write a goal, pick a role (write/research/image/deck), paste the prompt into a conversation; the executing agent reports back via `agents op=record` |

See [PRODUCT.zh.md](docs/PRODUCT.zh.md) for capabilities and limits, [REBUILD.md](docs/REBUILD.md) for the v2 architecture.

## Install

On the DSH **Plugins** page choose "Add plugin" with this directory's absolute path, or point `plugin_manager` `install_bundle` here.

After changing `client.js` or `index.js`, reload the plugin (disable and re-enable it in Plugins, or restart DSH).

## Tool actions

| action | What it does |
|---|---|
| `platforms` | Platform rules: limits, images, delivery |
| `list` / `read` | List library / read one post |
| `create` / `update` | Create / patch title, body, tags, status |
| `render` / `preview` | Platform variants / openable preview pages |
| `images` | Slot planning, offline covers, AI generation, anchored insert |
| `publish` | Export bundle or call configured platform APIs (`dryRun` rehearses) |
| `agents` | Agent task ledger (`op`: dispatch / list / read / record / remove) |
| `ideas` / `viral` / `assistant` / `metrics` | Ideas / teardowns / writing assistant / metrics |
| `trash` | Recoverable archive, never hard-deleted |
| `settings` | Storage path and account status |

## Skins

Six token-based design languages (`src/design-tokens.js`), switchable and remembered:

Study (paper & ink) / Atelier (dark studio) / Frameless (minimal) / macOS Daylight / **Jade (default)** / Warm Paper.

Change the default by editing `DEFAULT_SKIN` in `src/design-tokens.js`.

## Library

Default `~/.dsh/luozhi`, overridable via `LUOZHI_HOME`, `LUOZHI_POSTS`, `LUOZHI_CONFIG`.

```
~/.dsh/luozhi/
  settings.json        local config (path, image API, accounts)
  posts/<id>/
    post.md            single source of truth
    assets/            covers and illustrations
    variants/          derived files (deck.html, platform versions)
    publish/           bundles (copy + images + notes)
  agents.json          agent task ledger
  teardowns.json       viral teardown history
  trash/               recoverable archive
```

## Development

```bash
npm ci --ignore-scripts
npm run build          # bundles src into client.js
npm test               # 25 test files: editor, design system, modules, API, host, state machine
```

## License

MIT
