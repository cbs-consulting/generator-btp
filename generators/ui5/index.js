import Generator from "yeoman-generator";
import fs from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import chalk from "chalk";
import { globSync } from "glob";
import mergewith from "lodash.mergewith";
import {
  readJsonC,
  readJsonCSafe,
  writeJsonC,
  mergeArray,
  sortPackageJson,
} from "../../utils/jsonFile.js";
import { spawnSyncOrThrow } from "../../utils/spawn.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// typescript-eslint supports TypeScript below 6.1. An app keeps a version that
// works, because TypeScript 6 rejects options that are common in apps written
// for 5. Any other version, such as 7, makes npm install fail (ERESOLVE).
const TYPESCRIPT = "typescript@6";
const SUPPORTED_TYPESCRIPT = /^[~^]?[456](\.[\w-]+)*$/;

/**
 * The language an app is written in, which decides its ESLint configuration.
 * The sources decide, not tsconfig.json: earlier versions of this generator
 * also wrote one into JavaScript apps.
 *
 * @param {string} appDir
 * @returns {"ts" | "js"}
 */
function appLanguage(appDir) {
  const hasSources = (extension) =>
    globSync(`{webapp,src}/**/*.${extension}`, {
      cwd: appDir,
      ignore: ["**/node_modules/**", "**/*.d.ts"],
    }).length > 0;

  if (hasSources("ts")) return "ts";
  if (hasSources("js")) return "js";
  return fs.existsSync(join(appDir, "tsconfig.json")) ? "ts" : "js";
}

export default class extends Generator {
  _tplRoot = join(__dirname, "templates");
  _addRoot = join(__dirname, "additions");
  _ui5Root = __dirname;

  writing() {
    const appsRoot = join(this.destinationRoot(), "app");
    let appDirs = [];
    if (fs.existsSync(appsRoot)) {
      try {
        const entries = fs.readdirSync(appsRoot, {
          withFileTypes: true,
        });
        for (const e of entries) {
          if (!e.isDirectory()) continue;
          const appDir = join(appsRoot, e.name);
          const ui5Yaml = join(appDir, "ui5.yaml");
          if (fs.existsSync(ui5Yaml)) {
            appDirs.push(appDir);
          }
        }
      } catch {
        /* ignore */
      }
    }

    // Store for install() phase
    this._detectedUi5Apps = appDirs;

    if (appDirs.length === 0) {
      this.log(
        chalk.yellow(
          "⚠  No UI5 apps found. Run this generator from a CAP project root with apps in app/<name>/ (each with a ui5.yaml).",
        ),
      );
      return;
    }

    this.log(chalk.bold("🔎 The following apps were found:"));
    for (const appDir of appDirs) {
      this.log(` - ${basename(appDir)}`);
    }

    // Apply templates and merges to each detected UI5 app directory
    for (const appDir of appDirs) {
      const language = appLanguage(appDir);

      // 1) Copy template files into appDir
      this.fs.copyTpl(
        join(this._tplRoot, "eslint.config.mjs"),
        join(appDir, "eslint.config.mjs"),
        { language },
      );
      this.fs.copy(
        join(this._tplRoot, "ui5lint.config.mjs"),
        join(appDir, "ui5lint.config.mjs"),
      );

      // 2) Merge additions
      // package.json
      const destPkgPath = join(appDir, "package.json");
      const srcPkgPath = join(this._addRoot, "package.json");
      const destPkg = readJsonCSafe(this, destPkgPath, {});
      const addPkg = readJsonC(srcPkgPath, {});
      const mergedPkg = mergewith({}, destPkg, addPkg, mergeArray);
      this.fs.writeJSON(destPkgPath, sortPackageJson(mergedPkg));

      // tsconfig.json: make the types in @cds-models available. A JavaScript app
      // does not need the file, so it is only extended there, not created.
      const destTsPath = join(appDir, "tsconfig.json");
      if (language === "ts" || fs.existsSync(destTsPath)) {
        this._extendTsConfig(appDir, destTsPath);
      }
    }
  }

  // Changes the parsed file in place, which keeps the comments in it.
  _extendTsConfig(appDir, tsConfigPath) {
    const tsConfig = readJsonCSafe(this, tsConfigPath, {});
    const addTs = readJsonC(join(this._addRoot, "tsconfig.json"), {});
    tsConfig.compilerOptions ??= {};
    const { compilerOptions } = tsConfig;

    // A rootDir inside the app makes TypeScript refuse the types in
    // ../../@cds-models (TS6059), so the added rootDirs would be useless.
    if (
      typeof compilerOptions.rootDir === "string" &&
      !relative(appDir, resolve(appDir, compilerOptions.rootDir)).startsWith(
        "..",
      )
    ) {
      this.log(
        `   ${basename(appDir)}: removed "rootDir" from tsconfig.json, because it excludes the CAP types in @cds-models.`,
      );
      delete compilerOptions.rootDir;
    }

    if (!Array.isArray(compilerOptions.rootDirs)) {
      compilerOptions.rootDirs = [];
    }
    for (const rootDir of addTs.compilerOptions.rootDirs) {
      if (!compilerOptions.rootDirs.includes(rootDir)) {
        compilerOptions.rootDirs.push(rootDir);
      }
    }

    writeJsonC(this, tsConfigPath, tsConfig);
  }

  install() {
    if (this.options.skipInstall || this._detectedUi5Apps.length === 0) {
      return;
    }

    this.log(chalk.bold("\n📦 Installing npm dependencies for UI5 apps..."));
    const dependencies = readJsonC(join(this._ui5Root, "dependencies.json"));
    for (const appDir of this._detectedUi5Apps) {
      const devDeps = [...dependencies.devDependencies];
      const isTypeScript = appLanguage(appDir) === "ts";
      if (isTypeScript) {
        devDeps.push(...dependencies.typescriptDevDependencies);
      }

      const appPkg = readJsonCSafe(this, join(appDir, "package.json"), {});
      const declared =
        appPkg.devDependencies?.typescript ?? appPkg.dependencies?.typescript;
      if (declared ? !SUPPORTED_TYPESCRIPT.test(declared) : isTypeScript) {
        devDeps.push(TYPESCRIPT);
        if (declared) {
          this.log(
            chalk.yellow(
              `⚠  ${basename(appDir)}: replacing TypeScript ${declared} with ${TYPESCRIPT}, because typescript-eslint does not support it yet.`,
            ),
          );
        }
      }

      spawnSyncOrThrow(
        this,
        "npm",
        ["install", "--save-dev", "--save-exact"].concat(devDeps),
        { cwd: appDir },
        `npm install failed in ${appDir}. The configuration files are already written, so fix the problem and run the generator again.`,
      );
    }
  }

  end() {
    // writing() has already said that there are no apps.
    if (this._detectedUi5Apps.length === 0) {
      return;
    }

    this.log(chalk.bold.green("\n ✅ UI5 best practices applied."));
    this.log("Next steps:");
    this.log("1) Review/commit the changes.");
  }
}
