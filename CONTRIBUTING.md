# Contributing to Tokenbook

## Report a bug or suggest a feature

Check the [open issues](https://github.com/prosazhin/tokenbook/issues) for the same topic. Use the [issue forms](https://github.com/prosazhin/tokenbook/issues/new/choose) to report a bug or describe a feature. Reports and pull requests are welcome in English or Russian.

For security vulnerabilities, use [GitHub's private reporting form](https://github.com/prosazhin/tokenbook/security/advisories/new).

## Open a pull request

Fork the repository and create a branch from `main`. Keep the change focused. For behavior changes, add or update a test that captures the case. Update both README files if installation or usage changes. See [AGENTS.md](AGENTS.md) for project structure and coding conventions.

Use Node.js 22.22.0 or later and run these checks from the repository root.

```bash
npm ci
npm run lint
npm run build
npm test
npm run example
```

Open the pull request against `main`. Describe the change, how you verified it, and any related issue. For visible changes, a screenshot or a short set of steps helps reviewers see the result.
