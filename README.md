# tokenbook

[![npm version](https://img.shields.io/npm/v/tokenbook)](https://www.npmjs.com/package/tokenbook)
[![npm downloads](https://img.shields.io/npm/dm/tokenbook)](https://www.npmjs.com/package/tokenbook)
[![node](https://img.shields.io/badge/Node.js-22.22.0%2B-339933)](https://nodejs.org/)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**English** &nbsp; [Русский](https://github.com/prosazhin/tokenbook/blob/main/README.ru.md)

Tokenbook turns [DTCG 2025.10](https://www.designtokens.org/tr/2025.10/format/) design tokens into a searchable site. Compare values across themes, follow references, and copy the CSS for a token. Edit the source files in a local web app, run checks in CI, and publish the result as a static site or part of a Next.js app.

- [Website](https://prosazhin.dev/tokenbook?lang=en)
- [Documentation](https://prosazhin.dev/docs/tokenbook?lang=en)
- [Live example — pbstyles](https://prosazhin.github.io/pbstyles/)

[Quick start](#quick-start) &nbsp; [Web interface](#web-interface) &nbsp; [CLI](#cli) &nbsp; [Configuration](#configuration) &nbsp; [Publishing](#publishing-a-site) &nbsp; [AI context](#ai-context) &nbsp; [API](#nodejs-api) &nbsp; [Next.js](#nextjs-app-router) &nbsp; [Example](#example) &nbsp; [Development](#development)

## Quick start

[Open a color in pbstyles](https://prosazhin.github.io/pbstyles/en/tokens/?token=color.primary.300). Compare light and dark values, follow a reference to the original color, or copy the CSS variable.

For your own project, use Node.js 22.22.0 or later. Run these commands in an interactive terminal from the project root. npm installs Tokenbook, Next.js and React in a separate `.tokenbook/` directory and leaves your app dependencies unchanged.

```bash
npm install --prefix .tokenbook tokenbook
npx --prefix .tokenbook tokenbook init
```

If you already have `tokenbook.config.json`, replace `init` with `dev`. Open the URL printed in the terminal. The default is `http://localhost:3000`.

- **Existing DTCG tokens.** Choose **Project files** and select your base token folder. For `tokens/*.json`, the wizard suggests themes from `tokens/themes/`. Check their names and paths, turn off any you want to skip, and click **Connect**. For other layouts, edit the [configuration](#configuration).
- **Starting from scratch.** Choose **Starter set**, pick a base color and click **Create the set**. You can also import tokens or extract values from code.

Open **Tokens** and choose a color. Compare values across themes and copy the CSS variable. To check the files and build the site in `tokenbook-static/`, run these commands in another terminal.

```bash
npx --prefix .tokenbook tokenbook check
npx --prefix .tokenbook tokenbook build
```

## Installation

The examples below use `npx tokenbook` for a project dependency. For a separate installation, use `npx --prefix .tokenbook tokenbook` with the same arguments.

For the API or Next.js integration, install the package in your app. You need Next.js 16.4.6 or later and React and React DOM 19.2 or later within v19.

```bash
npm install tokenbook
```

## What the package does

Tokenbook reads JSON files from your project. The configuration tells it which files to load, how to combine themes, and what to publish. Keep the tokens, rules, and change history in Git alongside the code that uses them.

| Goal                                                 | Where to start                                                     |
| ---------------------------------------------------- | ------------------------------------------------------------------ |
| Find a token or check how to use it                  | Open **Tokens** on the published site                              |
| Create tokens, import a palette, or save style files | Run `npx tokenbook dev` and use the local editor                   |
| Validate a change or compare it with a release       | Run `check`, `audit`, `usage`, or `diff` in the terminal           |
| Share documentation                                  | Run `build` for static hosting or mount `tokenbook/next` in an app |
| Give an AI assistant access to tokens and rules      | Share the generated files or connect an HTTP MCP client            |

## Web interface

### On the published site

- **Tokens.** Search by name, value, or CSS variable. Paste a color or size to find close matches. Open a card to compare themes, follow references in either direction, and copy code. Use ← and → to browse adjacent tokens. Share a link such as `/tokens/?token=color.text.primary`.
- **Guidelines and pages.** Read guidance attached to a section, group, or token. Open the linked token directly from a Markdown example.
- **Audit.** Review text and icon contrast, color scales, spacing, type sizes, component states, and theme differences. Check which palette colors have no references and which CSS variables appear in the scanned code.
- **Changelog.** Compare old and new values in a release or follow one token’s history in its card.
- **CSS and AI context.** Copy generated styles, open context files, and find connection instructions for MCP.

The project controls which pages, sections, and card details appear. The site includes English, Russian, German, Spanish, French, Portuguese, and Chinese. You can also load your own translations.

### In the local editor

Run `npx tokenbook dev`. Saving changes writes to your project files. Review the diff in Git before committing.

Open **Changelog → Working tree**. Tokenbook compares files on disk with the latest commit (`HEAD`). To switch the baseline, enter a branch, tag or commit and click **Compare**. Filter by theme, change type or **Only with violations**. Select a token name to open its card. Saved entries remain under **History**.

In `tokenbook dev`, the visible tab updates after you save token files or switch branches. If JSON is incomplete, the page keeps the last valid data until the file is readable again.

Your draft stays in the open form. If the same token changes on disk, select **Compare with file**. Replace the draft or choose **Continue with my edits** to apply your edited fields to the latest version. Click **Save** to write the result. Reloading the browser discards the draft.

Live context files and MCP responses include the model version in the `X-Tokenbook-Revision` HTTP header. After external edits, click **Update copies** to refresh local context files on disk.

Local comparison requires Git and a config file in the selected revision. Use relative paths within the repository for token and theme sources. To publish a snapshot, run `npx tokenbook build --impact --git HEAD` with the changelog enabled. The site includes previous and current public token values and omits file paths, Git details and removed tokens. A regular build leaves the comparison out.

| Task                   | Steps                                                                                                                                                                |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create or edit a token | In **Tokens**, choose **Create token** or open a card and select **Edit**. Set the base value and any theme overrides. Replace references before deleting a token.   |
| Import tokens          | In **Settings → Import**, preview Tokens Studio, Figma Variables, CSS, or YAML. Choose a folder and whether to connect the files. Existing files are skipped.        |
| Document a decision    | Add a rule in **Guidelines** or in a token section. Use `{color.text.primary}` to link to a card.                                                                    |
| Save style files       | On **CSS**, select formats, enter paths, and click **Save**. Leave a path empty to preview that format only.                                                         |
| Configure the site     | In **Settings**, choose themes, languages, branding, published sections, audit checks, and MCP tools. Open **Help** for instructions in all seven bundled languages. |

Style outputs include CSS variables, a Tailwind 4 theme, SCSS and Less variables, SwiftUI, and Android XML. SCSS and Less reference the CSS variables, so include the generated CSS too. Tailwind uses the first theme as its base. Include the CSS variables for theme switching.

If someone changes a token, rule, or settings while you edit it, copy your draft before reopening the form. Apply it to the latest version and save again.

## CLI

Run `npx tokenbook <command>` from the project directory. Use `--config path/to/tokenbook.config.json` to select a configuration. Run `npx tokenbook --help` for the full list of flags.

| Command                            | Result                                                                                                                              |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `init`                             | Create a project. Use `--terminal` for prompts in the terminal, `--yes` for defaults, or `--github` to add a GitHub Pages workflow. |
| `dev --port 3000`                  | Start the editor on localhost.                                                                                                      |
| `check`                            | Check token types, values, references, themes, and configuration. Use `--strict` to fail on warnings.                               |
| `audit`                            | Check contrast, palette references, scales, spacing, and states. Exit with code 1 on failing contrast checks.                       |
| `usage ./src`                      | Find CSS variable references and literal values in code. Without paths, scan `usage` from the config or the current directory.      |
| `import css ./styles --out tokens` | Convert source files to DTCG JSON. Skip existing files and leave the configuration unchanged.                                       |
| `diff --git HEAD`                  | Show added, changed, and removed tokens in Markdown. Use `--from old/ --to new/` to compare two projects.                           |
| `build --check`                    | Validate tokens, check contrast, and test the build in a temporary directory. Leave the published site untouched.                   |
| `build --out public/docs`          | Export the site. Without `--out`, use `output` or `tokenbook-static/`.                                                              |
| `start --port 8080`                | Serve the built site and, by default, MCP. Use the same `--out` and `--base-path` as the build.                                     |
| `context --out docs-context`       | Export the enabled AI context files without building the site.                                                                      |
| `mcp --port 3100`                  | Test MCP locally without a site build.                                                                                              |

Use `--json` with `check`, `audit`, `usage`, or `diff` to process the report in a script.

### Import existing files

```bash
npx tokenbook import tokens-studio ./sets --out tokens
```

Use `tokens-studio`, `css`, or `yaml` with a file or directory. Use `figma-variables` with a single JSON file. Add the generated base files to `source` and the theme files to `themes`, then run `npx tokenbook check`. To preview changes and update the configuration in one operation, use **Settings → Import**.

### Check changes before pushing

```bash
npx tokenbook diff --git HEAD
npx tokenbook build --check
```

Both commands read your working tree. In CI, add `--strict` to `build --check` to fail on token validation warnings as well as errors, failing WCAG checks, or build failures.

The editor records token changes and connected imports in `tokenbook-changes/`. If you edited the files by hand, run `npx tokenbook diff --git HEAD --record --name 1.2.0` before committing. Use `--out changes.md` instead of `--record` to save a separate report. Choose a regular file outside the token and theme patterns. The command refuses links and protects the inputs of both versions.

### Review the impact of token changes

```bash
npx tokenbook diff --git HEAD --impact
npx tokenbook diff --from before/ --to after/ --impact --json --out impact.json
```

Change `brand.500` from `#6366f1` to `#8b5cf6`. Suppose the light theme uses `button.bg ← action.primary ← brand.500` and the dark theme uses `brand.300` for the same button. Three tokens change. The report counts four token/theme pairs because `brand.500` changes in both themes. Switching a reference without changing its value appears as `definition-only` and leaves the count unchanged.

- Set `"usage": ["src"]` in the new config. The command looks for old and new CSS variable names in the current code and lists files and line numbers. For old names it checks `usagePrefixes` from both configs. Matching color and size literals appear separately. These matches cannot establish whether a screen changed. The scan is `skipped` without configured paths and `partial` on read errors.
- The audit compares contrast by theme and token findings. Review `new`, `existing` and `resolved` issues. Check `uncompared` for missing measurements or disabled checks. Add `--fail-on-new-warnings` to exit with code 1 on new warnings, including a change from `info` to `warning`. Failure to load either project always stops the comparison.
- Markdown is the default. JSON includes `kind: "impact"`, `format: 1`, `summary`, `themes`, `changes`, unchanged chains in `unchanged`, `usage` and `audit`. Save the report with `--out`. For a regular changelog entry, remove `--impact` and add `--record`.

If your CSS uses `var(--theme-color-primary-300)` for `color.primary.300`, add `"usagePrefixes": ["theme-"]`. A `complete` scan finished without errors. Check `usage.scanned` for the number of files read. Check that it found a known reference to a changed token. Markdown groups identical references on the same line and shows their count. JSON keeps each occurrence.

For Git comparisons, `git` records the base SHA (`base`), the current commit (`head`) and local changes (`dirty`). A null value means the information was unavailable. The editor refreshes **In code** when files in `usage` change. If edits conflict, compare your draft with the file. Keeping a modified settings list replaces the entire list on save.

In a project with Tokenbook installed and a committed `package-lock.json`, use this workflow to compare the branch with the merge base and save both reports as a PR artifact. Comparing a clean checkout with `HEAD` yields no changes.

```yaml
on: pull_request
permissions:
  contents: read
jobs:
  impact:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
          ref: ${{ github.event.pull_request.head.sha }}
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: 22.x
      - run: npm ci
      - env:
          BASE: ${{ github.event.pull_request.base.sha }}
        run: |
          base=$(git merge-base "$BASE" HEAD)
          npx tokenbook diff --git "$base" --impact --out "$RUNNER_TEMP/impact.md"
          npx tokenbook diff --git "$base" --impact --json --out "$RUNNER_TEMP/impact.json"
      - uses: actions/upload-artifact@v4
        with:
          name: token-impact
          path: |
            ${{ runner.temp }}/impact.md
            ${{ runner.temp }}/impact.json
```

By default, new warnings do not fail the build. To fail the PR check on new warnings, add `--fail-on-new-warnings` to the command with `--json`. Add `if: ${{ !cancelled() }}` alongside `uses` in the artifact upload step to keep both reports even when the check fails. The Markdown summary lists new `info` contrast advisories separately. They do not affect the exit code.

## Configuration

When you connect project files, the wizard looks for a `themes/` subdirectory in the selected folder. Each file name without `.json` becomes a theme name. The `light` theme comes first when present.

For the wizard to detect a theme, use only letters, numbers, hyphens and underscores before `.json`, as in `dark-high.json`. The name `__proto__` is reserved. For other names or folder layouts, set `source` and `themes` manually. Specify contrast pairs in `contrast`.

The wizard remembers your theme selection when you reload the page. If you edit `themes` manually in the config and try to reconnect the files, the wizard stops and asks you to review the themes in Settings. Your changes stay in the config.

When you switch to your own files or extract values from code, the wizard removes only unchanged examples it created, including `rules/index.md`. Your rules and edited examples stay on disk.

Paths in `tokenbook.config.json` are relative to the directory that contains it.

```json
{
  "title": "Design system",
  "locale": "en",
  "source": ["tokens/*.json"],
  "themes": {
    "light": ["tokens/themes/light.json"],
    "dark": ["tokens/themes/dark.json"]
  },
  "generate": [{ "format": "css", "path": "styles/tokens.css" }]
}
```

| Setting                                      | What it controls                                          |
| -------------------------------------------- | --------------------------------------------------------- |
| `source`, `themes`                           | Base token files and theme overrides                      |
| `sections`, `views`                          | Token sections, their order, and how they appear          |
| `locale`, `locales`, `translations`          | Default language, available languages, and translations   |
| `title`, `brand`, `links`                    | Name and logo in the sidebar, links on the overview       |
| `pages`, `rules`, `changelog`                | Pages, rules, and the token changelog                     |
| `contrast`, `themeSurface`, `audit`, `usage` | Contrast pairs, theme backgrounds, checks, and code paths |
| `code`, `generate`                           | Token names in code and paths for generated styles        |
| `publish`, `site`, `card`                    | Published pages and visible site and card blocks          |
| `context`, `designMd`, `mcp`, `mcpTools`     | AI context files and MCP tools                            |
| `css`, `output`, `basePath`, `versions`      | Extra styles, build directory, and site version URLs      |

Define values and types in `tokens/base.json`. Tokens inherit the type of their group.

```json
{
  "color": {
    "$type": "color",
    "blue": { "$value": { "colorSpace": "srgb", "components": [0.145, 0.388, 0.922] } },
    "text": { "primary": { "$value": "{color.blue}" } }
  }
}
```

Save an empty object `{}` in `tokens/themes/light.json` to keep the base values for the light theme. Override the color in `tokens/themes/dark.json`.

```json
{
  "color": {
    "blue": { "$type": "color", "$value": { "colorSpace": "srgb", "components": [0.58, 0.77, 1] } }
  }
}
```

The value of `color.text.primary` now follows `color.blue` in both themes. Tokenbook resolves references for each theme. Use `$ref` with a JSON Pointer to reference a field within a value. Use `$extends` to inherit a group and override individual tokens.

To add a page, put a Markdown file in `pages/`. Keep shared rules in `rules/index.md` and token rules in `rules/<token-id>.md`. A reference such as `{color.text.primary}` opens the token card from Markdown. See the [pbstyles pages](examples/pbstyles/pages) for examples.

Open Settings and Help in `tokenbook dev` to change options and see examples. For all configuration fields, see [`TokenbookConfig`](src/core/types.ts).

## Publishing a site

To preview the build locally without MCP, run `npx tokenbook start --host 127.0.0.1 --port 8080 --no-mcp`.

Upload `tokenbook-static/` to a static host. If the site lives at a path such as `/docs/`, set `basePath: "/docs"` in the configuration or pass `--base-path /docs` when building.

Use a dedicated build directory. Set `output` in the configuration or pass `--out` to `tokenbook build`. If you use `--out` for the build, pass the same path to `tokenbook start`. For the first build, use a new or empty directory or one containing context copies with a `.tokenbook-context` file. Subsequent builds preserve files you add, such as `CNAME`. If a generated file would replace a manually added file, the build stops and keeps the previous site.

For a new project on GitHub Pages, run `npx tokenbook init --github`. This creates `.github/workflows/tokenbook.yml` and sets `basePath` to the directory name. If the repository name differs, update `basePath`. In GitHub, choose **Settings → Pages → Source → GitHub Actions**. The workflow checks tokens and builds the site with `--no-mcp`. It pins the version of Tokenbook used to run `init`.

To restrict access, use your host's access settings. Use `publish` and `sections[].hidden` to choose what goes into the public build.

## AI context

### Built-in AI assistant

Run `npx tokenbook dev` to use the assistant in the local editor. It is absent from static sites and works independently of MCP. No model is selected and no provider requests are made by default.

1. Open **Settings → AI**. Click **Connect AI** on the assistant card.
2. Select a company in the **AI settings** dialog. If you need a key, click **Get an API key**.
3. Copy the template from the dialog into `.env.local` next to `tokenbook.config.json`. Paste your key after `=` and save the file. The table below uses `your-key` as a placeholder. Exclude the file from Git. Avoid the `NEXT_PUBLIC_` prefix.
4. Return to the dialog. “API key found” means the editor has read the key. It requests the model list automatically, without sending project data or generating an answer.
5. Choose a model and set reasoning effort if available. Click **Save**. The dialog closes and the model appears on the card.

| Provider           | Line in `.env.local`          |
| ------------------ | ----------------------------- |
| OpenAI             | `OPENAI_API_KEY=your-key`     |
| Anthropic (Claude) | `ANTHROPIC_API_KEY=your-key`  |
| Google Gemini      | `GEMINI_API_KEY=your-key`     |
| Groq               | `GROQ_API_KEY=your-key`       |
| xAI (Grok)         | `XAI_API_KEY=your-key`        |
| Mistral AI         | `MISTRAL_API_KEY=your-key`    |
| DeepSeek           | `DEEPSEEK_API_KEY=your-key`   |
| OpenRouter         | `OPENROUTER_API_KEY=your-key` |

Tokenbook shows up to five models from available families. A saved model stays selectable even if the provider stops listing it. If the list is unavailable, check your access and click **Retry**. Catalog access does not guarantee that the selected model will respond. The provider may charge for requests.

For a compatible custom server, set `AI_BASE_URL` and `AI_API_KEY` together. Local servers only need a URL such as `AI_BASE_URL=http://127.0.0.1:11434/v1`. Remote servers require HTTPS and a key. The server must support `GET /models` and `POST /chat/completions`.

**Project defaults.** Click **Configure** on the card and choose a provider and model. If reasoning effort is adjustable, use the slider to select a level or **Auto** to let the assistant match the effort to the task. Click **Save**. Effort affects response time and token usage. It does not cap the cost of a request.

**Turn off reasoning.** Move the **Reasoning effort** slider to **No reasoning**. If the option is missing, choose another model. For example, [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) supports `none`, while [GPT-6.2 Sol](https://developers.openai.com/api/docs/guides/reasoning) requires at least `low`. The provider may still charge for the request. For some models, [Mistral](https://docs.mistral.ai/capabilities/reasoning) describes `none` as minimal thinking without a separate reasoning block.

If only one level is available, it is fixed. **Model default** in chat means Tokenbook omits the effort parameter. The provider may enable reasoning. If **Confirm** appears after you switch models, check the new setting before sending. If the saved project level is no longer available, click **Configure** and save a new choice.

**This chat.** Click **Ask AI** at the bottom right of the editor. At the bottom of the message box, choose a model from the same provider. If the model supports adjustable reasoning effort, choose a level from the list next to it. Your choice takes effect with the next message. This keeps your draft, conversation and project defaults.

**New chat** clears the conversation, draft, attached topic and undo action, and restores the project defaults. Project files stay intact.

**What the provider receives.** Make sure you can share the data. Keep keys out of chat. The request includes your question, language and screen type. For recognized product questions such as “How do I connect Figma?”, the assistant adds an excerpt from local help. A link below the answer opens that section. Questions that also refer to a specific token can include its values.

For project work, the assistant may include up to eight recent messages from the current revision, a sample of visible tokens and rules, audit findings and selected changes. Publication settings and context switches for rules and changelog apply. Draft generation also sends the unsaved description or rule text. The conversation lives in page memory. The provider handles requests according to its own terms.

**Working with answers.** Select **Ask AI** on a token card, **Suggest a fix** in the audit or **Explain changes** in the changelog. Edit the prefilled question. Use the cross beside the topic to detach it. **Enter** sends a message and **Shift+Enter** adds a line. You can draft a follow-up while waiting. Stopping and retrying a request keeps this draft.

- Request a rule template, an improvement to a rule or a token description. Insert the result into the form, edit it and save. Editing the text while waiting cancels the request.
- If the answer proposes an edit, compare the current and proposed values. **Check edit** previews the file, affected values and audit impact without writing. **Apply edit** updates one definition. **Undo edit** restores the previous value in the same chat while the project revision is unchanged. After a conflict, ask again.

**Turn off the assistant.** Use the switch on the assistant card in **Settings → AI**. Turning off the assistant or switching providers clears your conversation and draft. The key stays in the environment. Tokenbook keeps the provider, model and reasoning effort in `.tokenbook/ai.json`. You can change these settings while the assistant is off. Use the same switch to turn it back on with your saved settings.

### External assistants

Share `llms-full.txt` with a chat assistant or use `tokens.json` in scripts. With MCP, an assistant can search tokens, find the closest color or size, read guidelines, and check contrast across themes.

By default, the static build includes `llms.txt`, `llms-full.txt`, `tokens.md`, `tokens.json`, and `DESIGN.md`. Find their links on the AI context page. To export copies separately from the site, run `npx tokenbook context --out docs-context`.

In `tokenbook dev`, copies update automatically after you save tokens, rules, settings, or an import. Set `context.dir` to a subdirectory such as `docs-context` to override the default `output` folder. If the copies cannot be updated, the editor warns you and keeps your saved changes. Fix the output path or permissions, then use **Update copies** on the AI context page.

Tokenbook stores file hashes in `.tokenbook-context` in the copies folder. The `context --out` command updates these hashes when the path matches `output` or `context.dir`. For a separate export directory, it writes only the enabled files. Automatic updates remove disabled copies only if they are unchanged. Save any manual edits elsewhere before selecting **Update copies**. This action overwrites the files.

To let an agent look up tokens, run the site on a Node.js host.

```bash
npx tokenbook build
npx tokenbook start --port 8080
```

Connect `https://example.com/mcp` in a client that supports MCP over HTTP. Find the tool list and connection settings on the AI context page. Set `"mcp": "off"` to disable the server.

Static hosting serves files only. Keep the build and config on the server for `start`. MCP reads the current project sources, so deploy them with the config. By default, `start` listens on all network interfaces. Restrict access on your host or disable MCP with `--no-mcp`.

### Review changes with an agent

Run `npx tokenbook mcp --port 3100` in the project directory. Keep the server running and use the command for your client in a second terminal.

- [Codex](https://developers.openai.com/codex/mcp/) — `codex mcp add tokenbook --url http://127.0.0.1:3100/mcp`
- [Claude Code](https://code.claude.com/docs/en/mcp) — `claude mcp add --transport http tokenbook http://127.0.0.1:3100/mcp`

If `tokenbook dev` is running, use its URL with the path `/mcp/`. Check that `tools/list` includes `get_impact`. The comparison requires a config at `HEAD`. Local clients without an `Origin` header can use the tool when `publish.changelog` and `mcpTools.get_impact` are enabled. The shared `start` server keeps Git private. MCP is read-only. When asked, the agent can edit files with its own client.

> Compare the working tree with HEAD using get_impact. Read all pages of changes. List tokens with valueChanged=true by theme and explain the dependency paths. Look for new warnings in checks and code references in usage. Report gaps in coverage. Leave the files unchanged.

Start with `{}`. Send `revision` and pass `nextOffset` as `offset` until `nextOffset` is `null`. Pages contain 1 to 100 rows, default 25. Keep `revision` and reset the offset when switching parts. On `stale_revision`, discard previous pages and restart.

- Set `part` to `changes`, `unchanged` for unaffected themes, `checks` for audit results, `usage` for code references or `literals` for matching values. A matching value alone does not prove a dependency. Filter the first three parts by theme with `mode`.
- Check `coverage` and `diagnostics` for limitations. Each revision includes its published tokens. Scanning is limited to configured `usage` paths inside the project. The `checks` part requires `publish.audit` and `mcpTools.get_audit`.

**Without MCP**, run `npx tokenbook diff --git HEAD --impact --json` and give the report to the agent. Run `npx tokenbook context --out docs-context` to export enabled context files. Use `tokens.json` for values and `llms-full.txt` for rules. Repeat both commands after edits.

## Local change review

In `tokenbook dev`, open **Changelog → Working tree → Compare components**. Register examples in the project config. The built-in Button uses Tokenbook’s installed pbcomponents package and pbstyles colors. For an app or Storybook, supply a trusted local URL with fixed data. The `pages` field is optional.

```json
{
  "playground": {
    "button": true,
    "pages": [
      {
        "title": "Button",
        "url": "http://127.0.0.1:6006/iframe.html?id=components-button-button--button&viewMode=story"
      },
      { "title": "Cart", "url": "http://127.0.0.1:4000/cart?fixture=empty" }
    ]
  },
  "usagePrefixes": ["theme-"]
}
```

Connect the adapter in your test page or in `.storybook/preview.ts`. Use the exact Tokenbook origin including the port. Pass `{ pbstyles: true }` as a second argument if colors use `--theme-color-*`. The impact scanner can recognize the same application prefix via `usagePrefixes`.

```ts
import { connectTokenbook } from 'tokenbook/preview';

const disconnect = connectTokenbook('http://127.0.0.1:3000');
```

Call `disconnect()` on unmount. The selected page receives each version’s CSS variables including hidden editor tokens. Only connect trusted test pages. An acknowledgement means the adapter applied the variables. Verify that the component consumes them. Build-time styles require separate builds.

For snapshots, install Playwright in the project and run `npx playwright install chromium`. Start dev and pass the changelog URL and a new directory.

```bash
npx tokenbook snapshots 'http://127.0.0.1:3000/changelog/?example=button&mode=light&width=320&long=1&previewLang=ru' --out shots-01
```

Keep both PNGs and `report.json` as CI artifacts. The report checks overflow and viewport bounds for the body, buttons, links and elements marked with `data-tokenbook-check`. It reports contrast against solid opaque backgrounds with a 4.5∶1 reference. A null result means no measurement. A false `verified` flag means overrides are unconfirmed. Review screenshots manually. Widths are 320, 768 and 1280. Button states are `normal`, `disabled` and `loading`. The copied link opens the example at the selected Git base SHA. The button uses the editor language by default. Set `previewLang` to `ru`, `en`, `de`, `es`, `fr`, `pt` or `zh` to preview a different language. The link does not include working files.

In CI with Playwright and Chromium installed, run the commands below after fetching both revisions. Set `BASE` to the target branch SHA. Adjust the changelog URL for your `basePath`. Upload `shots` as a restricted artifact. Screenshots may contain test app data. Keep this step nonblocking until fixtures and fonts are stable.

```bash
set -e
base=$(git merge-base "$BASE" HEAD)
node_modules/.bin/tokenbook dev --port 3100 > tokenbook-dev.log 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
url=http://127.0.0.1:3100/changelog/
curl -fsS --retry 15 --retry-delay 1 --retry-connrefused "$url" -o /dev/null
node_modules/.bin/tokenbook snapshots "${url}?base=${base}&example=button&mode=light&width=320&long=1&previewLang=ru" --out shots
```

### Roles and migrations

Add `@role {component.button.fill} → {color.primary.300}` on its own line in a Markdown rule or set `"roles": [{"token":"component.button.fill","allowed":["color.primary.300"]}]` in the config. For an exception, add an `exception` object with a nonempty `owner` and `reason`. Run `npx tokenbook roles` to check direct references per theme. A `violation` without an exception exits with code 1. `suspect` marks a matching literal and `unknown` means insufficient data.

Review the patch first. Use `--to` to change the last name segment or `--remove` to delete a token. Repeat `--code` for selected CSS files from `usage`. Automatic code edits cover direct `var(--…)` calls, including prefixes in `usagePrefixes`. Ambiguous names stop the migration. Review dynamic names, undeclared prefixes and other languages manually.

```bash
npx tokenbook migrate --from color.brand --to accent --code src/button.css
npx tokenbook migrate --from color.brand --to accent --code src/button.css --apply <revision>
npx tokenbook migrate --undo <receipt>
```

Replace `revision` with the preview revision and `receipt` with the receipt returned on apply. Undo requires unchanged migration files. Keep `.tokenbook/migrations` private because it contains copies of changed files. Regenerate styles and context after applying changes.

To propose a value change, supply one token, its defining file relative to the config and a value in editor format. To edit a theme, choose the file that already overrides the value. The first command previews the patch, affected themes and audit findings without writing sources. Review the patch before running the second command. Keep it private because it contains source files.

```bash
npx tokenbook migrate --from color.brand --source tokens/colors.json --value '#2456ab'
npx tokenbook migrate --from color.brand --source tokens/colors.json --value '#2456ab' --apply "$REVISION"
npx tokenbook migrate --undo "$RECEIPT"
```

Set `REVISION` to the preview’s `revision` and `RECEIPT` to the saved change’s `receipt`. If approval is stale, review a new patch. Ask the agent to preview only. The project owner reviews and applies it. MCP remains read-only.

### Compare Figma JSON

Set `"figmaIds": {"VariableID:1:2":"color.brand"}` in the config to preserve a mapping after a rename. Other variables match by name path. Review collections, modes, types and aliases. Use `--ancestor` with a common original export for conflict detection. Without it only differences are known.

```bash
npx tokenbook figma-diff variables.json --git HEAD --ancestor original.json
npx tokenbook figma-diff variables.json --git HEAD --ancestor original.json --select VariableID:1:2 --out proposed.json
```

Omit `--git` to compare with the working tree. Repeat `--select` to select variables. The command creates a new JSON file with the selected values from tokens. The original export and Figma file stay unchanged. Save the command output as a review log. **AI context → MCP server → Agent tasks** offers five local review prompts.

When only Figma has changed since the common ancestor, `projectProposals` lists supported DTCG suggestions by theme. Review them using `migrate --source … --value …`. Resolve `conflict` manually. Export stops on a circular alias.

## Node.js API

Load the project model in a script without starting the site. This example prints CSS for all themes. Save it as `export.mjs` and run `node export.mjs`.

```js
import { cssFile, loadTokenbook } from 'tokenbook';

const model = await loadTokenbook('tokenbook.config.json');
process.stdout.write(cssFile(model));
```

To write files to the paths in `generate`, import `writeGenerated` from `tokenbook` and call `await writeGenerated('tokenbook.config.json')`. See the [package exports](src/index.ts).

## Next.js App Router

Mount the documentation in an existing app. Share the Tokenbook instance between the page and any route handlers you add.

```tsx
// app/docs/tokenbook.ts
import { createTokenbook } from 'tokenbook/next';

export const tokenbook = createTokenbook({
  config: 'tokenbook.config.json',
  route: '/docs',
});
```

```tsx
// app/docs/[[...slug]]/page.tsx
import { tokenbook } from '../tokenbook';

export const generateStaticParams = tokenbook.generateStaticParams;
export const generateMetadata = tokenbook.generateMetadata;
export default tokenbook.Page;
```

Styles load automatically. To add the built-in 404 or serve context files, use `tokenbook.NotFound` in `not-found.tsx` and `tokenbook.contextRoute('llms.txt')` as the `GET` handler in `llms.txt/route.ts`. Set `contextUrl` to the public URL of your context routes, such as `/docs`, to show links on the AI context page.

For `output: 'export'`, export `dynamicParams = false` from `page.tsx` and `dynamic = 'force-static'` from context route files. If your app has a `basePath`, pass it to `createTokenbook`. For on-demand rendering with `output: 'standalone'`, add the configuration, tokens, rules, and pages to `outputFileTracingIncludes`.

To load token details when a card opens, set `cardUrl: '/docs/cards'` in the shared instance and add the route below. If you use a Next.js `basePath`, include it at the start of `cardUrl` and `contextUrl`. The CLI configures the card route automatically for `tokenbook build`.

```ts
// app/docs/cards/[locale]/[file]/route.ts
import { tokenbook } from '../../../tokenbook';

export const dynamic = 'force-static';
export const dynamicParams = false;
export const GET = tokenbook.cardRoute.GET;
export const generateStaticParams = tokenbook.cardRoute.generateStaticParams;
```

## Example

[Browse the pbstyles token catalog](https://prosazhin.github.io/pbstyles/)

The [local pbstyles example](examples/pbstyles) includes light and dark themes, component tokens, Markdown pages and rules, a changelog, and sample code for the usage audit.

Run the commands below from the Tokenbook repository root after `npm ci` and `npm run build`.

```bash
npm run dev:pbstyles
npm run example
```

The [walkthrough pages](examples/pbstyles/pages) show how to explore token cards, search, generate all six style formats, import a CSS theme, and connect MCP.

The example includes a low-contrast color pair in the light theme. Both `audit` and `build --check` exit with code 1 for this configuration. Run `npm run example` to build the site and view the finding.

## Development

```bash
npm ci
npm run lint
npm run build
npm test
npm run example
```

`npm run example` builds the pbstyles site into `tokenbook-static/`. `npm run init:try` runs the setup wizard in a temporary directory.

To test search, token cards, style exports, and context sync warnings in a browser, build the package, install Chromium, and run the browser tests.

```bash
npx playwright install --only-shell chromium
npm run test:browser
```

To report an issue or open a pull request, see the [contribution guide](https://github.com/prosazhin/tokenbook/blob/main/CONTRIBUTING.md).

## Related projects

- [pbstyles](https://github.com/prosazhin/pbstyles) — base styles and tokens.
- [pbcomponents](https://github.com/prosazhin/pbcomponents) — React components used by Tokenbook.

## Author

[Evgenii Sazhin](https://prosazhin.dev/)

## License

[MIT](LICENSE). The pbstyles example includes its own [MIT license](examples/pbstyles/LICENSE).
