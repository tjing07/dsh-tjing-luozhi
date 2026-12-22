# 落纸 (dsh-tjing-luozhi)

Write Markdown in DSH, then typeset, illustrate, deck, research, and dispatch agents — one workbench.

## v2 Workbench

Switch modules from the left icon rail. The Settings gear is in the lower left:

| Module | What it does |
|---|---|
| **Write** | Three columns: post list / live-preview editor / inspector. Autosave 0.8s after typing; editor never remounts on id change. Inspector holds AI tools and image-slot planning |
| **PPT Studio** | Enter a brief, optionally select an article; **Generate HTML** turns the same brief into an editable long-form briefing (contents rail, tables, flows; single-file HTML). **Create PPT** builds page-by-page slides with designs, presenting and PPTX / HTML export |
| **Gallery** | Plans cover + inline slots from your headings, four visual styles re-derive prompts, one click inserts into the article |
| **Research** | Topic outlines, viral-article teardowns, idea inbox promotion, YouTube / Bilibili video summaries — all output lands in the library |
| **Agents** | Task ledger + dispatch prompts: write a goal, pick a role (write/research/image/deck), paste the prompt into a conversation; the executing agent reports back via `agents op=record` |

See [PRODUCT.zh.md](docs/PRODUCT.zh.md) for capabilities and limits, [REBUILD.md](docs/REBUILD.md) for the v2 architecture.

**Video summary:** paste a YouTube or Bilibili video link in Research to summarize it. YouTube subtitles come from the local `yt-dlp` (install with `brew install yt-dlp`); Bilibili uses its public API for subtitles, falling back to the description, danmaku and top comments when no subtitles are available (noted in the result). Summaries use the text model configured in Settings → LLM settings. If YouTube asks for sign-in verification (Sign in to confirm you're not a bot), the plugin falls back to the local ego lite browser (`ego-browser`) to open the video and read its "Show transcript" panel; a YouTube cookies.txt (Netscape format) at `~/.dsh/luozhi/cookies.txt` also works. Pasting transcript text directly is supported too.

**PPT Studio:** Open Luo Zhi in the DSH sidebar, then select PPT Studio on its home page or inner icon rail. No article is required. Specify a topic, audience and target duration and generate a deck directly or review the outline first. AI generation sends your brief and any selected article (up to 16,000 body characters) to the configured model. Offline extraction works with supplied facts only. You can also create blank slides. A single-page AI revision is only applied after review. Local projects autosave separately from posts and exports; wait for the save indicator, then reopen from My decks. Rehearse with notes and a timer, or present without notes. Change design without calling the model.

**Generating HTML:** the bottom action row of the brief offers two choices. **Generate HTML** turns the same brief into a long-form briefing, opened in the block editor for further editing, preview and export. **Create PPT** keeps the page-by-page slide flow. In a briefing, **Back to slides** returns to the deck brief.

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
| `deck` | `options`, `outline`, `revise` (use `ai` explicitly), `list`, `read`, `save`, `trash`, `export` (slides or project ID) |
| `report` | Briefing (long-form HTML): `outline` from `prompt`, optional `id` (source article), `material` (pasted text), `sections` (3–16) and `density`; defaults to `mode=local` and only calls a model when you pass `mode=ai`. `list`/`read`/`save`/`trash` manage projects, `export` writes one HTML file from `report` or `projectId`, `from-deck` converts slides into a first draft |
| `ideas` / `viral` / `assistant` / `metrics` | Ideas / teardowns / writing assistant / metrics |
| `trash` | Recoverable archive, never hard-deleted |
| `settings` | Storage and account status; `op=connections` shows active routes without exposing keys |

## Settings

Appearance remembers the theme, interface/body font, and interface base size (12–20 px, default 14 px) locally. An explicitly chosen font applies to both interface text and the writing article's title and body; **Theme default** restores the skin's reading font. Open the font picker to search grouped families and preview their local fonts before choosing; missing fonts fall back without downloading anything. The size setting does not resize article text or exported slides. The six themes are:

The **reading width** slider (520–1440 px, default 700 px) adjusts the writing column in real time and remembers the setting. The available panel width is still the upper bound; typography, other modules and exports are unchanged. Use **Default width** to reset just this value. Editor headings and the focused editor no longer add decorative borders.

### Briefing (long-form HTML)

**Briefing** is generated from the same PPT Studio brief by **Generate HTML** (or by **Turn into briefing** from a deck preview) for reviews, internal walkthroughs and informal sessions where far more detail is needed than slides allow. Each export is a single self-contained HTML file: sticky table of contents on the left, sections with paragraphs, tables, lists, comparison panels, flows, key figures, callouts and code on the right. It opens offline and prints to PDF.

- **Two ways to draft**: AI generation writes the long document directly, with no slide length limits; source mode stays offline and keeps the article's headings, tables and lists as they are.
- **Block editor**: add, remove and reorder sections on the left; inside a section add, remove and reorder blocks — paragraph, list, table (add rows and columns, edit cells), cards, comparison, flow (pain/gain/decision steps), key figures, callout, code, subheading.
- **Preview equals export**: the preview uses the same renderer, and it refuses to open until the title, sections and empty blocks are fixed, naming the section that is incomplete.
- **Look**: sticky table of contents with scroll highlighting, three palettes (teal, ink, cinnabar), and headings that already carry their own numbering are not numbered twice.
- **Turn into briefing** in PPT Studio converts the current deck into a first draft you can expand in the block editor.

Study (paper & ink) / Atelier (dark studio) / Frameless (minimal) / macOS Daylight / **Jade (default)** / Warm Paper.

**LLM settings** shows two rows: text and image. Click a model to load the choices; selecting a model saves it immediately. Open **Advanced** for manual IDs, credentials and provider changes, then click **Save**. Each row supports Magpie, OpenAI, Gemini or a custom OpenAI-compatible API; text also supports DeepSeek. OpenAI image settings include size and quality, Gemini offers aspect ratios.

When the text model has never been configured, opening LLM settings probes the local Magpie gateway (`http://127.0.0.1:3425/v1`); if it is reachable and lists text models, a default text model (preferring `auto/deepseek-v4.1-flash`) is configured automatically. Existing settings are never overwritten.

New keys are stored in the DSH credential service, never returned to the dialog. A saved key is retained only for the same endpoint and provider. Each model remembers its last saved Magpie and direct connection. Changing the active connection is an explicit user action; no direct request falls back to Magpie.

## Library

Default `~/.dsh/luozhi`, overridable via `LUOZHI_HOME`, `LUOZHI_POSTS`, `LUOZHI_CONFIG`.

```
~/.dsh/luozhi/
  settings.json        local config (path, image API, accounts)
  deck-projects/       editable presentations, with recoverable trash in trash/
  presentations/       separate PPTX / HTML exports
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
npm test               # editor, modules, API, credentials, model routing and state machine
```

## License

MIT
