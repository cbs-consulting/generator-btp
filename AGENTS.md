# Agent instructions

Instructions for AI coding agents (Claude Code, Codex, OpenCode, Copilot and others) working in
this repository. People are welcome to read them too. What the generator does is in the
[README](README.md); how it works and how to extend it is in [DEVELOPMENT.md](DEVELOPMENT.md).

## What this repository is

`generator-btp` (npm package `@cbs-consulting/generator-btp`, Node.js 22.22.1+, ES modules, no build
step) is a Yeoman generator that sets up SAP CAP projects and adds best practices to UI5 apps, with
linting, tests, a dev container and an Azure DevOps setup.

| Path | What it is |
| --- | --- |
| `generators/app/` | The entry point: the menu that starts the other generators. |
| `generators/cap/` | The CAP generator. `features.js` decides which files, dependencies and scripts each CDS feature brings. |
| `generators/ui5/`, `generators/devcontainer/`, `generators/setup-azure-devops/` | The other generators. The CAP generator uses the last two. |
| `generators/*/templates/` | Files copied into the new project. A leading `_` in the name is removed. |
| `generators/*/additions/` | Files merged into files that exist already. |
| `utils/` | Shared helpers: `--answers`, presets, names, JSON merging, running commands. |
| `scripts/` | The dev container test and the version check of the Release workflow. |
| `skills/generator-btp/` | Agent skill for users, published as a plugin in the cbs Agentic Marketplace. |
| `**/__tests__/` | Vitest suite, next to the code it tests. |

## Commands

| What | Command |
| --- | --- |
| Install | `npm ci` |
| Whole suite (always run this) | `npm test` |
| One file | `npx vitest run generators/ui5` |
| Lint and formatting (CI checks both) | `npm run lint && npm run format:check` |
| Fix both | `npm run lint:fix && npm run format` |
| Generated project in its dev container (needs Docker) | `npm run test:devcontainer` |

If you can't run the dev container test, say so when you report results. CI runs it on every pull
request.

## Rules

- **Templates belong to the generated project,** not to this repository. They follow the generated
  project's own ESLint and Prettier setup, so ESLint and Prettier skip them here.
- **What depends on a CDS feature is decided in `generators/cap/features.js`,** not in the templates
  one by one.
- **Prompts go through `this.prompt()`, have a `name` and validate their input,** so `--answers`
  works. Add a new prompt to `skills/generator-btp/references/answers.md`.
- **Give a version in every `dependencies.json`,** at least the major. Dependabot doesn't read these
  files.
- **Every pull request adds a line under `## Unreleased` in `CHANGELOG.md`**, written for users,
  or gets the label `no changelog`. Add the heading if the last release removed it.
- **Only a release changes the version** in `package.json`.
- **Dependencies are pinned exactly** (npm versions without `^`, GitHub Actions by commit SHA).
  Don't add a runtime dependency without asking.
- **The required checks are called "Test" and "Changelog entry",** as in every cbs-consulting
  repository. Renaming one blocks every merge until the branch rule is changed too.

## Conventions

- **Docs move with behavior.** Update the README for users, `DEVELOPMENT.md` for the workflow or the
  layout, and the skill when a prompt or option changes.
- **Writing style.** Docs, comments, messages and changelog use short, plain sentences and say what
  happens for the user.
- **Commits and PRs.** Commit messages are free-form: say what changed and why. The PR fills in
  `.github/pull_request_template.md`.

## Don'ts

- Don't skip, disable or loosen a test to make CI pass.
- Don't run the Release workflow, publish to npm or push tags.
- Don't commit `node_modules/`, `*.tgz` or `.env*`.
