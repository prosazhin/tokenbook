# tokenbook

[![npm version](https://img.shields.io/npm/v/tokenbook)](https://www.npmjs.com/package/tokenbook)
[![npm downloads](https://img.shields.io/npm/dm/tokenbook)](https://www.npmjs.com/package/tokenbook)
[![node](https://img.shields.io/badge/Node.js-22.22.0%2B-339933)](https://nodejs.org/)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**English** · [Русский](https://github.com/prosazhin/tokenbook/blob/main/README.ru.md)

Tokenbook turns [DTCG 2025.10](https://www.designtokens.org/tr/2025.10/format/) design tokens into a searchable site. Compare values across themes, follow references, and copy the CSS for a token. Edit the source files in a local web app, run checks in CI, and publish the result as a static site or part of a Next.js app.

🌐 [Website](https://prosazhin.dev/tokenbook?lang=en) ·
📖 [Documentation](https://prosazhin.dev/docs/tokenbook?lang=en) ·
🧪 [Live example — pbstyles](https://prosazhin.github.io/pbstyles/)

[Quick start](#quick-start) · [Web interface](#web-interface) · [CLI](#cli) · [Configuration](#configuration) · [Publishing](#publishing-a-site) · [AI context](#ai-context) · [API](#nodejs-api) · [Next.js](#nextjs-app-router) · [Example](#example) · [Development](#development)

## What the package does

Tokenbook reads JSON files from your project. The configuration tells it which files to load, how to combine themes, and what to publish. Keep the tokens, rules, and change history in Git alongside the code that uses them.

| Goal                                                 | Where to start                                                     |
| ---------------------------------------------------- | ------------------------------------------------------------------ |
| Find a token or check how to use it                  | Open **Tokens** on the published site                              |
| Create tokens, import a palette, or save style files | Run `npx tokenbook dev` and use the local editor                   |
| Validate a change or compare it with a release       | Run `check`, `audit`, `usage`, or `diff` in the terminal           |
| Share documentation                                  | Run `build` for static hosting or mount `tokenbook/next` in an app |
| Give an AI assistant access to tokens and rules      | Share the generated files or connect an HTTP MCP client            |

## Installation

Use Node.js 22.22.0 or later, Next.js 16.4.6 or later, and React and React DOM 19.2 or later within v19.

```bash
npm install tokenbook next react@19 react-dom@19
```

## Quick start

In a project without a Tokenbook configuration, run the following command.

```bash
npx tokenbook init
```

In an interactive terminal, this creates `tokenbook.config.json` and starter files, then starts the local site. Open the URL printed in the terminal. Choose existing token files, import a set, generate a palette from a base color, or extract colors, spacing, radii, and font sizes from your code.

**Already have a configuration?** Run `npx tokenbook dev` and open the URL printed in the terminal. The default is `http://localhost:3000`.

Open **Tokens**, select a token, and copy its CSS variable. To check the project and publish the site, run these commands from the project directory.

```bash
npx tokenbook check
npx tokenbook build
```

Upload the contents of `tokenbook-static/` to your host. To serve the build locally without MCP, run `npx tokenbook start --host 127.0.0.1 --port 8080 --no-mcp`.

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

| Task                   | Steps                                                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Create or edit a token | In **Tokens**, choose **Create token** or open a card and select **Edit**. Set the base value and any theme overrides. Replace references before deleting a token. |
| Import tokens          | In **Settings → Import**, preview Tokens Studio, Figma Variables, CSS, or YAML. Choose a folder and whether to connect the files. Existing files are skipped.      |
| Document a decision    | Add a rule in **Guidelines** or in a token section. Use `{color.text.primary}` to link to a card.                                                                  |
| Save style files       | On **CSS**, select formats, enter paths, and click **Save**. Leave a path empty to preview that format only.                                                       |
| Configure the site     | In **Settings**, choose themes, languages, branding, published sections, audit checks, and MCP tools. Open **Help** for instructions in English or Russian.        |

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

The editor records token changes and connected imports in `tokenbook-changes/`. If you edited the files by hand, run `npx tokenbook diff --git HEAD --record --name 1.2.0` before committing. Use `--out changes.md` instead of `--record` to save a separate report.

## Configuration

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

Upload `tokenbook-static/` to a static host. If the site lives at a path such as `/docs/`, set `basePath: "/docs"` in the configuration or pass `--base-path /docs` when building.

Use a dedicated build directory. Set `output` in the configuration or pass `--out` to `tokenbook build`. If you use `--out` for the build, pass the same path to `tokenbook start`. For the first build, use a new or empty directory or one containing context copies with a `.tokenbook-context` file. Subsequent builds preserve files you add, such as `CNAME`. If a generated file would replace a manually added file, the build stops and keeps the previous site.

For a new project on GitHub Pages, run `npx tokenbook init --github`. This creates `.github/workflows/tokenbook.yml` and sets `basePath` to the directory name. If the repository name differs, update `basePath`. In GitHub, choose **Settings → Pages → Source → GitHub Actions**. The workflow checks tokens and builds the site with `--no-mcp`. It pins the version of Tokenbook used to run `init`.

To restrict access, use your host's access settings. Use `publish` and `sections[].hidden` to choose what goes into the public build.

## AI context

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
