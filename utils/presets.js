import fs from "node:fs";
import { resolve } from "node:path";

// Organisation-specific defaults live in presets, so the generator's own
// defaults work for anyone without a login. A preset is chosen with
// `--preset <name|file.json>` or the BTP_GENERATOR_PRESET environment variable.

export const PRESET_ENV_VAR = "BTP_GENERATOR_PRESET";

const DEFAULT_PRESET = {
  // Public image that cbs's private base image mirrors. Pinned to a Debian
  // release, so a new one does not reach existing projects by itself.
  baseImage: "mcr.microsoft.com/devcontainers/base:2-debian13",
  // Empty means the generated project gets a self-contained pipeline instead
  // of a template from a shared repository.
  pipelineRepository: "",
};

export const PRESETS = {
  default: DEFAULT_PRESET,
  cbs: {
    ...DEFAULT_PRESET,
    // Same image, pulled through cbs's Docker Hub organisation so pulls count
    // against the company's Docker licences. Requires `docker login`.
    baseImage: "cbsgroupdocker/cbs-debian:latest",
    // cbs's shared CAP pipeline in Azure DevOps.
    pipelineRepository: "Central-Pipelines/central-cap-pipeline",
  },
};

const PRESET_KEYS = Object.keys(DEFAULT_PRESET);

/**
 * Resolves a preset by name, or loads it from a JSON file whose keys override
 * the default preset. Throws on unknown names, unreadable files and unknown keys,
 * so a typo never silently falls back to the defaults.
 *
 * @param {string} [nameOrPath] - preset name or path to a JSON file; empty means "default"
 * @param {string} [cwd] - base directory for relative file paths
 * @returns {typeof DEFAULT_PRESET & { name: string }}
 */
export function resolvePreset(nameOrPath, cwd = process.cwd()) {
  const value = nameOrPath?.trim() || "default";

  if (Object.hasOwn(PRESETS, value)) {
    return { name: value, ...PRESETS[value] };
  }

  if (!value.endsWith(".json")) {
    throw new Error(
      `Unknown preset "${value}". Use one of: ${Object.keys(PRESETS).join(", ")}, or a path to a .json file.`,
    );
  }

  const file = resolve(cwd, value);
  let custom;
  try {
    custom = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`Cannot read preset file ${file}: ${error.message}`, {
      cause: error,
    });
  }

  if (typeof custom !== "object" || custom === null || Array.isArray(custom)) {
    throw new Error(
      `Preset file ${file} must contain a JSON object, for example {"baseImage": "registry.example.com/debian:latest"}.`,
    );
  }

  const unknownKeys = Object.keys(custom).filter(
    (key) => !PRESET_KEYS.includes(key),
  );
  if (unknownKeys.length > 0) {
    throw new Error(
      `Unknown key(s) in preset file ${file}: ${unknownKeys.join(", ")}. Allowed: ${PRESET_KEYS.join(", ")}.`,
    );
  }

  for (const [key, setting] of Object.entries(custom)) {
    if (typeof setting !== "string") {
      throw new Error(`"${key}" in preset file ${file} must be a string.`);
    }
  }
  if (custom.baseImage?.trim() === "") {
    throw new Error(`"baseImage" in preset file ${file} must not be empty.`);
  }

  return { name: file, ...DEFAULT_PRESET, ...custom };
}

/**
 * Registers the `--preset` option on a generator. Call from its constructor.
 *
 * @param {object} gen - Yeoman generator
 */
export function registerPresetOption(gen) {
  gen.option("preset", {
    type: String,
    description: `Organisation preset: ${Object.keys(PRESETS).join(", ")}, or a path to a .json file (env: ${PRESET_ENV_VAR})`,
  });
}

/**
 * The preset for a generator run: the `--preset` option, then the environment
 * variable, then "default".
 *
 * @param {object} gen - Yeoman generator
 */
export function presetFor(gen) {
  return resolvePreset(
    gen.options.preset ?? process.env[PRESET_ENV_VAR],
    gen.destinationRoot(),
  );
}
