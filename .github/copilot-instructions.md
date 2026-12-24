# Copilot instructions

Follow [AGENTS.md](../AGENTS.md) at the repository root. It holds the layout, the test commands
and the rules CI enforces.

The short version:

- Files in `templates/` and `additions/` belong to the generated project, not to this repository.
- What depends on a CDS feature is decided in `generators/cap/features.js`.
- Prompts work with `--answers`; a new one is added to `skills/generator-btp/references/answers.md`.
- `npm run lint` and `npm run format:check` pass.
- Every pull request adds a user-facing line under `## Unreleased` in `CHANGELOG.md`, or gets the label `no changelog`.
- Dependencies and GitHub Actions are pinned exactly.
