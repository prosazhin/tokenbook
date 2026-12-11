# tokenbook

[![npm version](https://img.shields.io/npm/v/tokenbook)](https://www.npmjs.com/package/tokenbook)
[![npm downloads](https://img.shields.io/npm/dm/tokenbook)](https://www.npmjs.com/package/tokenbook)
[![node](https://img.shields.io/badge/Node.js-22.22.0%2B-339933)](https://nodejs.org/)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**English** · [Русский](https://github.com/prosazhin/tokenbook/blob/main/README.ru.md)

Tokenbook builds a documentation site from design tokens. Connect your [DTCG 2025.10](https://www.designtokens.org/tr/2025.10/format/) files, configure themes, and publish a static site or embed the documentation in Next.js.

[Example](#example) · [npm](https://www.npmjs.com/package/tokenbook) · [Releases](https://github.com/prosazhin/tokenbook/releases)

## Contents

- [Features](#features)
- [Installation](#installation)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Commands](#commands)
- [Publishing a site](#publishing-a-site)
- [AI context](#ai-context)
- [Next.js App Router](#nextjs-app-router)
- [Example](#example)
- [Development](#development)
- [Related projects](#related-projects)
- [Author](#author)
- [License](#license)

## Features

- **Token catalog.** Preview colors, typography, sizes, and other values. Search by name or value and open a token to follow its references or compare themes.
- **Rules and pages.** Add Markdown to a section, group, or token. Edit tokens, rules, and settings on the local site.
- **Validation and audits.** Check types, references, contrast, scales, and token usage in code. Record changes in the changelog.
- **Import and export.** Import Tokens Studio, Figma Variables, CSS, and YAML. Generate CSS, Tailwind 4, SCSS, Less, SwiftUI, and Android files.
- **AI context.** Publish files with tokens and rules. Connect MCP so an agent can find tokens and check contrast.

## Installation

Use Node.js 22.22.0 or later and Next.js 16.4.6 or later. React and React DOM must be on version 19.2 or later in the 19.x series.

```bash
npm install tokenbook next react react-dom
```

## Quick start

```bash
npx tokenbook init
```

Run `init` in a terminal to create starter files and open setup in your browser. If you already have tokens, connect them in the site settings or set their paths in `tokenbook.config.json`. Use `--terminal` to answer questions in the terminal or `--yes` to use the defaults.

```bash
npx tokenbook dev     # Open the local site with editing enabled
npx tokenbook check   # Validate tokens
npx tokenbook build   # Build a static site in tokenbook-static/
```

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

Find all tokens at `/tokens/`. Use `/tokens/?token=color.text.primary` to link directly to a token. Reference a whole token with `{color.text.primary}` or `$ref`. Use JSON Pointer to reference a field within a value. `$extends` inherits a group, and local tokens override inherited ones. References resolve separately for each theme.

In `tokenbook dev`, open the Tokens page to add a token. Enter its path, type, file, and value. Open the token editor to change or delete it. Deleting a token removes its definitions from base and theme files. If other tokens reference it, update those references first. Edit inherited values in the source group.

If a token, rule, or settings changed while you were editing, Tokenbook rejects the stale save. Copy your unsaved edits, reopen the editor or reload Settings, and apply them to the current version.

To add a page, put a Markdown file in `pages/`. Keep shared rules in `rules/index.md` and token rules in `rules/<token-id>.md`. A reference such as `{color.text.primary}` opens the token card from Markdown. See the [pbstyles pages](examples/pbstyles/pages) for examples.

Open Settings and Help in `tokenbook dev` to change options and see examples. For all configuration fields, see [`TokenbookConfig`](src/core/types.ts).

## Commands

| Command                               | What it does                                                                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `init`                                | Creates starter files and opens project setup                                                                                |
| `dev`                                 | Runs the local site with editing enabled                                                                                     |
| `check --strict`                      | Validates tokens and configuration. With `--strict`, warnings also cause exit code 1                                         |
| `audit`                               | Checks contrast, scales, grids, and other token properties                                                                   |
| `usage ./src`                         | Finds token CSS variables and matching values in code                                                                        |
| `import <format> <path> --out tokens` | Converts Tokens Studio, Figma Variables, CSS, or YAML to DTCG JSON. Use `tokens-studio`, `figma-variables`, `css`, or `yaml` |
| `diff --git HEAD`                     | Shows token changes. Add `--record` to write them to the changelog                                                           |
| `build`                               | Builds a static site                                                                                                         |
| `start --port 8080`                   | Serves the built site and MCP with Node.js                                                                                   |
| `context --out docs-context`          | Writes AI context files to a separate directory                                                                              |
| `mcp --port 3100`                     | Runs an MCP server for testing on localhost                                                                                  |

Run commands as `npx tokenbook <command>`. Use `npx tokenbook --help` to see all flags. Set a custom configuration path with `--config path/to/file.json`.

## Publishing a site

Upload `tokenbook-static/` to a static host. If the site lives at a path such as `/docs/`, set `basePath: "/docs"` in the configuration or pass `--base-path /docs` when building.

Use a dedicated build directory. Set `output` in the configuration or pass `--out` to `tokenbook build`. If you use `--out` for the build, pass the same path to `tokenbook start`. The first build needs a new or empty directory. Subsequent builds preserve files you add, such as `CNAME`. If a generated file would replace a manually added file, the build stops and keeps the previous site.

For a new project on GitHub Pages, run `npx tokenbook init --github`. This creates `.github/workflows/tokenbook.yml` and sets `basePath` to the directory name. If the repository name differs, update `basePath`. In GitHub, choose **Settings → Pages → Source → GitHub Actions**. The workflow checks tokens and builds the site with `--no-mcp`. It pins the version of Tokenbook used to run `init`.

To restrict access, use your host's access settings. Use `publish` and `sections[].hidden` to choose what goes into the public build.

## AI context

By default, the static build includes `llms.txt`, `llms-full.txt`, `tokens.md`, `tokens.json`, and `DESIGN.md`. Find their links on the AI Context page. To export copies separately from the site, run `npx tokenbook context --out docs-context`.

In `tokenbook dev`, set `context.dir` to a subdirectory such as `docs-context` and enable `context.sync` to update the copies after saving tokens, rules, or settings. If the copies cannot be updated, the editor warns you and keeps your saved changes. Fix the output path or permissions, then use **Update copies** on the AI Context page.

To let an agent look up tokens, run the site on a Node.js host.

```bash
npx tokenbook build
npx tokenbook start --port 8080
```

Connect `https://your-domain/mcp` in a client that supports MCP over HTTP. Find the tool list and connection settings on the AI Context page. Set `"mcp": "off"` to disable the server.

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

Styles load automatically. To add the built-in 404 or serve context files, use `tokenbook.NotFound` in `not-found.tsx` and `tokenbook.contextRoute('llms.txt')` as the `GET` handler in `llms.txt/route.ts`. Set `contextUrl` to the public URL of your context routes, such as `/docs`, to show links on the AI Context page.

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

The [pbstyles example](examples/pbstyles) brings the full workflow into one project. It includes light and dark themes, component tokens, Markdown pages and rules, a changelog, and sample code for the usage audit.

```bash
npm run dev:pbstyles
npm run example
```

The [walkthrough pages](examples/pbstyles/pages) show how to explore token cards, search, generate all six style formats, import a CSS theme, and connect MCP.

## Development

```bash
npm ci
npm run lint
npm run build
npm test
npm run example
```

`npm run example` builds the pbstyles site into `tokenbook-static/`. `npm run init:try` runs the setup wizard in a temporary directory.

To test search, token cards, and the context sync warning in a browser, build the package, install Chromium, and run the browser tests.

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
