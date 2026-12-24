# Copilot instructions

Follow [AGENTS.md](../AGENTS.md) at the repository root. It holds the layout, the test commands
and the rules CI enforces.

The short version:

- Prompts go through `this.prompt()` with a `name` and a `validate`, so `--answers` works; new keys go into the skill's `references/answers.md`.
- What a CDS feature changes lives in `generators/cap/features.js`.
- Versions in `dependencies.json` give at least the major; the generator's own dependencies are pinned exactly.
- Every pull request adds a user-facing line under `## Unreleased` in `CHANGELOG.md`, or gets the label `no changelog`.
- Code runs with Node.js 22 or newer, as ES modules.
- GitHub Actions are pinned by commit SHA.
