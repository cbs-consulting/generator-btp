# Agent instructions

Instructions for AI coding agents (Claude Code, Codex, OpenCode, Copilot and others) working in
this repository. People are welcome to read them too. What the generators write is in the
[README](README.md); how they are put together is in [DEVELOPMENT.md](DEVELOPMENT.md).

## What this repository is

`generator-btp` (npm package `@cbs-consulting/generator-btp`, run as `yo @cbs-consulting/btp`,
Node.js 22+, plain ES modules, no build step) is a Yeoman generator. It scaffolds SAP CAP
projects with ESLint, Prettier, pre-commit hooks, MTA extensions, a dev container and an Azure
DevOps setup, and adds linting and TypeScript settings to UI5 apps.

| Path | What it is |
| --- | --- |
| `generators/app/` | The entry point: a menu that runs one of the other generators. |
| `generators/cap/` | The CAP generator. It runs `cds init` and includes the dev container and Azure DevOps generators. |
| `generators/cap/features.js` | Everything that depends on the chosen CDS features: `cds init` arguments, skipped templates, left-out dependencies and scripts. |
| `generators/ui5/`, `generators/devcontainer/`, `generators/setup-azure-devops/` | The other generators. |
| `generators/*/templates/` | Files copied into the project. A leading `_` is removed from the name; `.ts` files become `.js` without TypeScript. |
| `generators/*/additions/` | JSON files merged into the project's existing files. |
| `generators/*/dependencies.json` | The npm packages a generator installs into the project. |
| `utils/` | Shared code: `--answers`, presets, naming, JSON merging, the `cds-dk` check, `spawn`. |
| `skills/generator-btp/` | Agent skill for users, published as a plugin in the cbs Agentic Marketplace. `references/answers.md` lists every `--answers` key. |
| `plugin.json`, `.claude-plugin/plugin.json` | The plugin manifests. |
| `scripts/` | The dev container smoke test and the version check of the Release workflow. |
| `__tests__/`, `generators/*/__tests__/`, `utils/__tests__/` | Vitest suite. `__tests__/` checks the changelog, the plugin and the release version. |

## Commands

| What | Command |
| --- | --- |
| Install | `npm ci` |
| Whole suite (always run this) | `npm test` |
| One generator | `npx vitest run generators/cap/__tests__` |
| Lint and format | `npm run lint` and `npm run format:check` (`npm run lint:fix`, `npm run format` fix them) |
| Generate a project and boot its dev container (needs Docker) | `npm run test:devcontainer` |
| Try a generator | `npm link`, then `yo @cbs-consulting/btp` in an empty folder |

ESLint and Prettier cover the `*.js` and `*.mjs` files; `npm run hooks` turns on the pre-commit
hook that runs them on staged files. Match the style of the surrounding code (ES modules, double
quotes, semicolons).

## Rules

- **Generator names, options and `--answers` keys are public.** Users and the agent skill call
  `yo @cbs-consulting/btp:<name>` with them. Renaming one is a breaking change; say so in the
  changelog.
- **Prompts go through `this.prompt()`** with a `name` and a `validate`, so `--answers` works for
  them. A generator that prompts calls `registerAnswersOption(this)` and `warnUnusedAnswers(this)`.
  Add every new key to `skills/generator-btp/references/answers.md`.
- **What a CDS feature changes is decided in `generators/cap/features.js`:** the `cds init`
  arguments, the templates to skip, and the dependencies and scripts to leave out. Templates read
  the choice from `features`.
- **Versions in `dependencies.json` give at least the major.** Without one, the next major goes
  straight into new projects. Dependabot does not read these files; raise them by hand, and
  `@sap/cds` together with `CDS_DK_MAJOR` in `utils/cdsDk.js`.
- **The generator's own dependencies are pinned exactly** (npm versions without `^`, GitHub
  Actions by commit SHA, with the version in a comment). Don't add a dependency without asking.
- **Generated projects get their ESLint and Prettier configs from `@cbs-consulting/tools`.**
  Don't copy those configs into the templates.
- **Every pull request adds a line under `## Unreleased` in `CHANGELOG.md`**, written for users,
  or gets the label `no changelog`.
- **Only a release changes the version in `package.json`;** `__tests__/changelog.test.js` fails
  while it has no entry in `CHANGELOG.md`. See [Publishing](DEVELOPMENT.md#publishing).
- **The required checks are called "Test features" and "Changelog entry".** Renaming one blocks
  every merge until the branch rule is changed too. Pull requests merge through a merge queue, so
  a workflow that provides a required check also runs on `merge_group`.

## Conventions

- **Docs move with behavior.** Update the README when what a generator writes or asks changes,
  DEVELOPMENT.md when the way to work on it changes, and the skill when the setup steps change.
- **Writing style.** Docs, comments, messages and changelog use short, plain sentences in the
  present tense and say what happens for the user. Error messages say what is wrong and how to fix
  it.
- **Commits and PRs.** The subject is an imperative sentence in plain words; the body says why,
  and the PR fills in `.github/pull_request_template.md`.

## Don'ts

- Don't skip, disable or loosen a test to make CI pass.
- Don't run the Release workflow, publish to npm or push tags.
- Don't commit `node_modules/`, `*.tgz` or `.env*`.
