# Luo Zhi (dsh-tjing-luozhi)

Write Markdown, typeset it, illustrate it, and publish it — inside DSH.

A minimal single-column writing desk: the bundled CodeMirror 6 editor styles headings, emphasis, lists, quotes and code in place, inactive lines conceal syntax, and moving the caret back reveals it. The `…` menu opens typeset preview, AI illustrations, publishing, delete and settings. Notes live on disk and edits are written back automatically.

See [docs/PRODUCT.zh.md](docs/PRODUCT.zh.md) for capabilities and verified boundaries.

## Install

In DSH open **Plugins** > **Add plugin** and point it at this directory, or call `plugin_manager` `install_bundle` with the absolute path.

## Panels

| Entry | Purpose |
|---|---|
| Typeset preview… | WeChat / Xiaohongshu / X / Toutiao / Douyin / blog layouts, three WeChat themes, one-click copy |
| AI illustrations… | Offline covers (three styles, export PNG), image plan, external image generation |
| Publish… | WeChat draft, X thread, publish packages for the rest |
| Settings… | note directory, image API, WeChat and X accounts |

## Tool

| action | purpose |
|---|---|
| `platforms` | platform limits: title/body length, image count, delivery |
| `list` / `read` | list posts / read one post |
| `create` / `update` | create or change title, body, tags, status |
| `render` / `preview` | write platform variants / browser preview pages |
| `images` | image plan, offline cover, AI generation (`op`: plan / cover / generate) |
| `publish` | build publish packages or call configured platform APIs (`dryRun` for a rehearsal) |
| `trash` | move into the recoverable backup, never delete permanently |
| `settings` | report the save directory and account status |

## Library

`~/.dsh/luozhi` by default; override with `LUOZHI_HOME`, `LUOZHI_POSTS` or `LUOZHI_CONFIG`.

```
~/.dsh/luozhi/
  settings.json        local settings (directory, image API, accounts)
  posts/<id>/
    post.md            single source of truth
    assets/            covers and illustrations
    variants/          derived files, rebuildable
    publish/           publish packages (captions, images, notes)
  trash/               recoverable backups
```

## Develop

```bash
npm ci --ignore-scripts
npm run build        # emits the self-contained client.js artifact
npm test             # 13 suites: editor, config, images, publish, API, panels, Host
```

## License

MIT
