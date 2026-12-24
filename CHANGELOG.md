# Changelog

What changed in each release of `@cbs-consulting/generator-btp`, newest
first. Add your change under "Unreleased" in the same pull request; a check
fails otherwise, unless the pull request has the label "no changelog". To
release, raise the version in `package.json` and rename "Unreleased" to that
version and the date. The tests fail while the version in `package.json` has
no entry here, and the Release workflow publishes the entry as the GitHub
release notes.

## 1.7.0 - 2026-12-24

- The CAP generator works without the `typescript` feature. It then creates a
  JavaScript project; before, `cds init` stopped with "Cannot mix Node.js and
  Java".
- `mta.yaml`, the MTA extensions, the pipeline, the ESLint and Vitest configs,
  the sample handler, the sample test and the npm scripts match the CDS
  features you choose. Before, they always assumed HANA, XSUAA, the HTML5
  repository and TypeScript. `ias` and `ams` get their services and bindings.
- Project names with umlauts, `&`, quotes or colons give valid package, service
  and schema names: "Müller & Söhne" becomes `mueller-soehne`. A name without
  any letter or digit is refused, and the CAP generator shows the technical
  name it uses.
- The output of `cds`, `npm` and `git` is shown, and a missing command is named
  together with how to install it. Before, a failure only gave an exit code.
- A new CAP project no longer asks to overwrite the files `cds init` has just
  written, so `--force` is not needed for it.
- With `--skip-install`, `package.json` lists all tools, so a later
  `npm install` completes the project. The next steps mention it.
- The CAP generator accepts a target folder whose name is not a valid package
  name, such as "My Project".
- `--answers` refuses unknown CDS features, `null` and a `minReviewers` that is
  not a whole number, and a preset file is checked for wrong types.
- The CAP generator refuses a folder that already has a project in it, before
  it changes anything. Inside another git repository it creates no nested one
  and leaves the hooks of the outer one alone.
- The CAP generator can add private npm feeds to the dev container, like the
  dev container generator (`npmFeeds` in `--answers`).
- The CAP generator runs `npm install` once instead of three times.
- `http` is left out without `tiny-sample`, since `cds init` fails on it in a
  project that has no service.
- The production build of a new TypeScript CAP project contains the service
  handlers again. Recent `@sap/cds-dk` versions create a `tsconfig.json` with
  `noEmit`, so `npm run build` succeeded without them and the deployed app had
  no custom logic. The generator now adds a `tsconfig.cdsbuild.json`. To fix an
  existing project, copy that file from a new one.
- HDI auto-undeploy is off unless an MTA extension turns it on, which only
  `dev.mtaext` and `test.mtaext` do. In production, removing an entity no longer
  drops its table and data.
- `npm run create-ownHDI` names the container after your Cloud Foundry user and
  refuses the name of the shared database, which it used by default before. It
  waits until the container is ready instead of for five seconds.
- The pre-commit hook formats and lints only the staged files, and is also set
  up when a cloned project is installed with npm 12.
- `npm run upgrade-deps` skips updates that other packages do not support yet,
  such as TypeScript 7.
- The CAP generator installs fixed major versions of all packages. It stops if
  the global `@sap/cds-dk` is older than version 10 and warns if it is newer.
- The generated `.gitignore` covers `.env` files and no longer `.github/`.
- The git aliases are only added with Azure DevOps, and `git close-ticket` can
  push a branch that is not on the remote yet.
- `npm run coverage-report` opens the report, and Vitest no longer warns about
  its config file, which is now `vitest.config.mjs`.
- `npm run lint` and `npm run ui5lint` work in UI5 apps. Before, both stopped
  with an import error. Run the UI5 generator again to repair an existing app.
- The UI5 generator gives JavaScript apps the JavaScript lint rules, and no
  longer creates a `tsconfig.json` in them.
- The UI5 generator installs TypeScript 6 in apps that use version 7, which
  typescript-eslint does not support yet. Before, `npm install` failed.
- The UI5 generator keeps the comments in `tsconfig.json`, and removes a
  `rootDir` that hides the CAP types from the app.
- The UI5 generator no longer reports success when it finds no apps.
- A `package.json` or `tsconfig.json` with a syntax error stops the run. Before,
  it counted as empty and could be overwritten.
- npm feed values are trimmed and checked, and project names with spaces work.
- Two clones of a project can have their dev containers open at the same time.
  The default base image is pinned to Debian 13, and the MCP servers to a
  release line.
- The Azure DevOps `setup.sh` creates the build validation and merge policies
  again. It stopped before them without an error, because the Azure CLI refused
  one of its queries.
- The Azure DevOps setup registers `azure-pipelines.yaml`, the file that the CAP
  generator writes, instead of `azure-pipelines.yml`. The standalone setup keeps
  `azure-pipelines.yml` in a project that has only that file. `setup.sh` stops
  when the pipeline file does not exist or an existing pipeline uses another
  one, because the build validation would block every pull request.
- The Azure DevOps repository URL can be the clone URL
  (`https://ORG@dev.azure.com/...`), a `visualstudio.com` URL or the short URL
  of a project's default repository. Encoded names such as `My%20Project` are
  decoded.
- `setup.sh` shows why a policy could not be created and stops, instead of
  reporting that it "may already exist". It names the actual default branch and
  creates the initial commit on the configured main branch.
- `setup.sh` reads `azure-devops.env` as text. Before, commands in a value, such
  as `$(...)` in a pipeline name, were run.

## 1.6.0 - 2026-11-26

- Includes the changes of 1.5.0, which was not published to npm.
- The CAP generator adds the `sqlite` feature when `test` is selected without
  it, so the generated tests have a database instead of failing with "No
  database connection".
- When `npm install` fails, the CAP generator says how to finish the setup by
  hand. A plain `npm install` would leave out the linting and test tools.
- The menu of `yo @cbs-consulting/btp` uses the `select` prompt, so inquirer no
  longer warns that the `list` prompt is deprecated.
- The README says that `@cbs-consulting/tools` and the other tools are
  installed into the project, not globally.
- `--answers <file.json|JSON>` answers the prompts without asking, for CI and
  coding agents. Missing answers take their defaults, and a wrong answer stops
  the run with the key's name.
- Agent skill `generator-btp`, installable from the cbs agentic marketplace,
  that sets up a project with the generator: it asks what the project needs,
  runs the generator with `--answers` and goes through the next steps.
- `yo @cbs-consulting/btp` waits for the generator you choose in the menu.
  Before, the run could end before that generator had written its files.
- Add contributing guide, code of conduct, security policy, issue and pull
  request templates, and Dependabot updates for npm, GitHub Actions and the
  dev container.
- The personal HDI container script uses the current `cf target` instead of
  internal org and space defaults; pass `--org`/`--space` to retarget.
- Without a preset, the CAP generator writes a self-contained
  `azure-pipelines.yaml` that lints, tests and builds the MTA archive, instead
  of referencing the internal `Central-Pipelines/central-cap-pipeline`
  repository. `--preset cbs` keeps using that shared pipeline.
- Update yeoman-generator to 10.

## 1.5.0 - 2026-10-23

- Replace Jest with Vitest for testing in CAP projects
- Add script for creating a personal HDI container

## 1.4.0 - 2026-10-20

- Open source under the Apache-2.0 license, developed on
  [GitHub](https://github.com/cbs-consulting/generator-btp).
- The generated dev container uses the public
  `mcr.microsoft.com/devcontainers/base:debian` image, so no registry login is
  needed. Organisation defaults live in presets: `--preset cbs` (or
  `BTP_GENERATOR_PRESET=cbs`) uses the cbs Docker Hub mirror of the same
  image, and a preset can also be a JSON file.
- The dev container is image-based: no Dockerfile or post-create scripts. The
  tooling comes from the [cbs Dev Container Features](https://github.com/cbs-consulting/container-features),
  and MCP servers for CDS, UI5 and Fiori are preconfigured.
- Private Azure DevOps npm feeds are added through the `npm-feeds` feature;
  the token is asked for when the container is created.
- With Azure DevOps, the generated `azure-pipelines.yaml` uses a shared CAP
  pipeline repository; the generator asks for its path.
- The UI5 generator is for the UI5 apps of a CAP project only, warns when it
  finds none, and pins the apps' devDependencies to exact versions.
- The CAP generator respects `--skip-install`, stops with a clear message when
  `git init` or `cds init` fails, and only makes the scripts in `scripts/`
  executable.
- The first commit of a generated CAP project passes the pre-commit hook
  (lint-staged and tests).
- Template folders starting with `_` are renamed correctly at every level, for
  example `_.devcontainer/`.
- Needs Node.js 22.22.1 or newer.
- Releases are staged on npm with provenance and go live only when a
  maintainer approves them. `CHANGELOG.md` ships in the npm package.

## 1.3.3 - 2026-04-23

- Generated CAP projects use ts-jest again, as `cds test` no longer sets it up.
- The Cloud Foundry CLI plugins install on aarch64.
- ESLint in generated projects ignores `*.config.mjs` files.

## 1.3.0 - 2026-03-31

- New `setup-azure-devops` generator, also included in the CAP generator: a
  script that sets up branches, branch policies, merge strategies and the
  pipeline, with recommended defaults or every value asked for. It handles
  empty repositories.
- The CAP features passed to `cds init` can be chosen.
- The target directory can be chosen.

## 1.2.10 - 2026-02-12

- Git aliases: `cleanup-branches`, merge strategies with auto-completion, and
  the remote default branch as the comparison base. Fixes for opening and
  closing ticket branches.

## 1.2.7 - 2026-02-11

- The database schema name defaults to the project name.
- The Node.js memory option `max-old-space-size` is set without a unit.

## 1.2.5 - 2026-02-08

- Fixes for loading the sub-generators and `glob`.

## 1.2.1 - 2026-02-07

- Fixes for the ESLint version, the UI5 linter import path and `rootDir`.

## 1.2.0 - 2026-02-07

- Tests for every generator, with vitest.

## 1.1.3 - 2026-02-07

- ESLint is pinned to version 9, cds-typer is configured, and the database
  integrity check is enabled.

## 1.1.0 - 2026-02-06

- New `devcontainer` generator.

## 1.0.4 - 2026-02-05

- Generated projects get a `.gitattributes` with normalised line endings, and
  the dev container updates global packages.

## 1.0.0 - 2026-02-05

- First release: the CAP and UI5 generators.
