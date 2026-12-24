import chalk from "chalk";
import { globSync } from "glob";
import mergewith from "lodash.mergewith";
import fs from "node:fs";
import os from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Generator from "yeoman-generator";
import {
  mergeArray,
  readJsonC,
  readJsonCSafe,
  sortPackageJson,
} from "../../utils/jsonFile.js";
import { spawnSyncOrThrow } from "../../utils/spawn.js";
import { checkCdsDkVersion } from "../../utils/cdsDk.js";
import { normalizeName, validateName } from "../../utils/naming.js";
import { presetFor, registerPresetOption } from "../../utils/presets.js";
import {
  applyBestPracticeDefaults,
  azureRepoUrlPrompt,
  detailedAzureDevOpsPrompts,
  parseAzureRepoUrl,
  useBestPracticesPrompt,
} from "../../utils/azureDevOps.js";
import { copyTemplateTree } from "../../utils/templates.js";
import {
  registerAnswersOption,
  warnUnusedAnswers,
} from "../../utils/answers.js";
import { promptNpmFeeds } from "../devcontainer/index.js";
import {
  CDS_FEATURES,
  adaptPackageJson,
  cdsInitArgs,
  dependenciesFor,
  featureFlags,
  parseSpec,
  resolveFeatures,
  skipTemplate,
} from "./features.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// The files by which `cds init` recognizes an existing project.
const PROJECT_FILES = ["package.json", "pom.xml", ".cdsrc.json"];

export default class extends Generator {
  _tplRoot = resolve(__dirname, "./templates");
  _addRoot = resolve(__dirname, "./additions");
  _capRoot = __dirname;

  constructor(args, opts) {
    // install() below installs everything, so Yeoman must not run another
    // `npm install` because package.json changed.
    super(args, opts, { customInstallTask: true });
    registerPresetOption(this);
    registerAnswersOption(this);
  }

  async initializing() {
    const preset = presetFor(this);
    const startDir = this.destinationRoot();
    const aPrompt = [];

    aPrompt.push(
      {
        type: "input",
        name: "targetDirectory",
        message:
          "Enter the target directory for the project (use '.' to generate in the current directory):",
        default: ".",
        validate(sInput) {
          if (sInput.trim().length === 0) {
            return "Target directory must not be empty.";
          }
          const target = resolve(startDir, sInput.trim());
          const existing = PROJECT_FILES.find((file) =>
            fs.existsSync(join(target, file)),
          );
          return existing
            ? `${target} already contains a project (${existing}). This generator creates new projects only: choose an empty or new folder, or use \`cds add\` to extend the existing project.`
            : true;
        },
      },
      {
        type: "input",
        name: "projectName",
        message: "Enter the project name:",
        validate: validateName("Project name"),
        default: "My new CAP project",
      },
      {
        type: "input",
        name: "customerName",
        message: "Enter the customer's name:",
        validate: validateName("Customer name"),
        default: "My Customer",
      },
      {
        type: "input",
        name: "dbSchema",
        message: "Enter the database schema name?",
        validate(sInput) {
          return /^[A-Za-z0-9_]+$/.test(sInput)
            ? true
            : "Database schema name must consist of letters (A-Z), digits and underscores.";
        },
        default(answers) {
          return normalizeName(answers.projectName)
            .toUpperCase()
            .replaceAll("-", "_");
        },
      },
      {
        type: "checkbox",
        name: "cdsFeatures",
        message: "Select the CDS features to add (via cds add ...):",
        choices: CDS_FEATURES,
        validate(selected) {
          if (selected.length > 0) {
            return true;
          }
          return "At least one CDS feature must be selected.";
        },
      },
      {
        type: "confirm",
        name: "useAzureDevOps",
        message: "Is Azure DevOps used for version control and CI/CD?",
        default: true,
      },
    );

    const answers = await this.prompt(aPrompt);

    answers.projectName = answers.projectName.trim();
    answers.customerName = answers.customerName.trim();

    // Normalize names for use in subsequent prompts and templates
    answers.projectNameNormalized = normalizeName(answers.projectName);
    answers.customerNameNormalized = normalizeName(answers.customerName);
    answers.pipelineAlias = "cap";
    answers.baseImage = preset.baseImage;

    // Change the destination root when a custom target directory is specified
    const targetDir = answers.targetDirectory.trim();
    if (targetDir !== ".") {
      const resolvedTarget = resolve(this.destinationRoot(), targetDir);
      fs.mkdirSync(resolvedTarget, { recursive: true });
      this.destinationRoot(resolvedTarget);
    }

    // If using Azure DevOps, prompt for additional configuration
    if (answers.useAzureDevOps) {
      this.log(chalk.bold("\n⚙️  Configuring Azure DevOps settings..."));

      // First, ask for repository URL
      const initialAzurePrompts = [
        azureRepoUrlPrompt(),
        {
          type: "input",
          name: "pipelineRepository",
          message:
            "Enter the shared pipeline repository path (PROJECT/REPOSITORY), or leave empty for a self-contained pipeline:",
          default: preset.pipelineRepository || undefined,
          validate(input) {
            const value = input?.trim() ?? "";
            if (value === "" || /^[^/\s]+\/[^/\s]+$/.test(value)) {
              return true;
            }
            return "Enter the shared pipeline repository as PROJECT/REPOSITORY, or leave it empty.";
          },
        },
        useBestPracticesPrompt(),
      ];

      const initialAzureAnswers = await this.prompt(initialAzurePrompts);
      Object.assign(answers, initialAzureAnswers);
      answers.pipelineRepository = answers.pipelineRepository?.trim() ?? "";

      // Parse Azure DevOps repository URL to extract organization, project, and repo names
      const parsedRepo = parseAzureRepoUrl(answers.azureRepoUrl);
      if (parsedRepo) {
        Object.assign(answers, parsedRepo);
      }

      // If not using best practices, ask for detailed configuration
      if (!answers.useBestPractices) {
        const detailedAzureAnswers = await this.prompt(
          detailedAzureDevOpsPrompts(answers.projectNameNormalized),
        );
        Object.assign(answers, detailedAzureAnswers);
      } else {
        applyBestPracticeDefaults(answers);

        this.log(
          chalk.green(
            "✓ Using best practice defaults for Azure DevOps configuration",
          ),
        );
      }
    }

    answers.npmFeedsString = await promptNpmFeeds(this);

    warnUnusedAnswers(this);

    const { features, notes } = resolveFeatures(answers.cdsFeatures);
    answers.cdsFeatures = features;
    answers.features = featureFlags(features);
    notes.forEach((note) => this.log(chalk.yellow(note)));

    this.log(
      `Technical name for the package, MTA and services: ${chalk.bold(answers.projectNameNormalized)}`,
    );

    checkCdsDkVersion(this);

    this.log(chalk.bold("\n🚀 Initializing CAP project..."));
    await this._flushLog();
    this._initCapProject(answers);

    await this._initGitRepository();

    this.answers = answers;
  }

  /**
   * Yeoman prints log messages with a delay. This waits for them, so that they
   * appear before the output of a command that starts next.
   */
  async _flushLog() {
    await this.env.adapter.onIdle?.();
  }

  /**
   * Runs `cds init` in a temporary folder and takes over its files, so that they
   * are written together with the generator's own ones. That way
   * - the target folder may have any name: `cds init` refuses names such as
   *   "My Project",
   * - Yeoman only asks before overwriting files that the user already had, and
   *   not about the ones `cds init` has just created,
   * - a failing `cds init` leaves no half-made project behind.
   */
  _initCapProject({ projectNameNormalized, cdsFeatures }) {
    // `cds init` accepts up to 64 characters.
    const name = projectNameNormalized.slice(0, 64);
    const tempDir = fs.mkdtempSync(join(os.tmpdir(), "generator-btp-"));
    try {
      spawnSyncOrThrow(
        this,
        "cds",
        cdsInitArgs(name, cdsFeatures),
        { cwd: tempDir },
        "`cds init` failed, see its output above.",
        "`cds` was not found. Install @sap/cds-dk globally and run the generator again:\n  npm install -g @sap/cds-dk",
      );

      const projectDir = join(tempDir, name);
      globSync("**", {
        cwd: projectDir,
        dot: true,
        nodir: true,
        posix: true,
      }).forEach((fileName) => {
        this.fs.write(
          this.destinationPath(fileName),
          fs.readFileSync(join(projectDir, fileName)),
        );
      });
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }

  /**
   * Creates a git repository, unless the project already is in one. A repository
   * inside another one would be left out of the outer one's commits.
   */
  async _initGitRepository() {
    if (fs.existsSync(this.destinationPath(".git"))) {
      return;
    }

    const outer = this.spawnSync("git", ["rev-parse", "--show-toplevel"], {
      stdio: "pipe",
      reject: false,
    });
    if (outer?.exitCode === 0) {
      this._outerRepository = outer.stdout.trim();
      this.log(
        chalk.yellow(
          `The project is inside the git repository ${this._outerRepository}, so it gets no repository and no pre-commit hook of its own. Run \`npx lint-staged && npm test\` in the project folder from that repository's hook to have the same checks.`,
        ),
      );
      return;
    }

    this.log(chalk.bold("\n🔧 Initializing git repository..."));
    await this._flushLog();
    spawnSyncOrThrow(
      this,
      "git",
      ["init"],
      undefined,
      "Failed to initialize a git repository, see the output above.",
      "Failed to initialize a git repository. Ensure git is installed and on your PATH.",
    );
  }

  writing() {
    this.log(chalk.bold("\n✍️  Writing files..."));
    const { features } = this.answers;

    // 1) Copy CAP-specific templates
    copyTemplateTree(this, join(__dirname, "templates"), this.answers, {
      // The git aliases create Azure DevOps pull requests with the Azure CLI.
      skip: (fileName) =>
        (["azure-pipelines.yaml", "_.gitconfig.aliases"].includes(fileName) &&
          !this.answers.useAzureDevOps) ||
        skipTemplate(fileName, features),
      rename: (targetPath) =>
        features.typescript ? targetPath : targetPath.replace(/\.ts$/, ".js"),
    });

    // 2) Copy devcontainer files from the devcontainer generator
    copyTemplateTree(
      this,
      resolve(__dirname, "../devcontainer/templates"),
      this.answers,
    );

    // 3) Copy Azure DevOps setup files from the setup-azure-devops generator
    if (this.answers.useAzureDevOps) {
      copyTemplateTree(
        this,
        resolve(__dirname, "../setup-azure-devops/templates"),
        this.answers,
      );
    }

    // 4) Merge additions into existing files
    // package.json
    const destPkgPath = this.destinationPath("package.json");
    const srcPkgPath = join(this._addRoot, "package.json");
    const destPkg = readJsonCSafe(this, destPkgPath, {});
    const addPkg = readJsonC(srcPkgPath, {});
    const mergedPkg = mergewith({}, destPkg, addPkg, mergeArray);
    mergedPkg.name = this.answers.projectNameNormalized;
    if (!this.answers.useAzureDevOps) {
      delete mergedPkg.scripts["git-config"];
    }
    adaptPackageJson(mergedPkg, features);
    if (this._outerRepository) {
      // A git repository has one set of hooks. simple-git-hooks would replace
      // those of the outer repository, and delete the ones it does not know.
      delete mergedPkg["simple-git-hooks"];
      if (mergedPkg.scripts.prepare?.includes("simple-git-hooks")) {
        delete mergedPkg.scripts.prepare;
      }
    }
    // Listed here and not only by `npm install`, so that the project is complete
    // with --skip-install too.
    const { dependencies, devDependencies } = this._dependencies();
    for (const [key, specs] of Object.entries({
      dependencies,
      devDependencies,
    })) {
      const entries = specs.map(parseSpec);
      mergedPkg[key] = Object.fromEntries(
        [
          ...Object.entries(mergedPkg[key] ?? {}),
          ...entries.map(({ name, version }) => [name, version]),
        ].sort(([a], [b]) => (a < b ? -1 : 1)),
      );
    }
    this.fs.writeJSON(destPkgPath, sortPackageJson(mergedPkg));

    // tsconfig.json
    if (features.typescript) {
      const destTsPath = this.destinationPath("tsconfig.json");
      const srcTsPath = join(this._addRoot, "tsconfig.json");
      const destTs = readJsonCSafe(this, destTsPath, {});
      const addTs = readJsonC(srcTsPath, {});
      const mergedTs = mergewith({}, destTs, addTs, mergeArray);
      this.fs.writeJSON(destTsPath, mergedTs);
    }

    // .vscode/settings.json
    const destVsSettingsPath = this.destinationPath(".vscode/settings.json");
    const addVsSettingsPath = join(this._addRoot, ".vscode/settings.json");
    const destVsSettings = readJsonCSafe(this, destVsSettingsPath, {});
    const addVsSettings = readJsonC(addVsSettingsPath, {});
    const mergedVsSettings = mergewith(
      {},
      destVsSettings,
      addVsSettings,
      mergeArray,
    );
    this.fs.writeJSON(destVsSettingsPath, mergedVsSettings);

    // Remove undeploy.json from db folder
    const undeployPath = this.destinationPath("db/undeploy.json");
    this.fs.delete(undeployPath);
  }

  /**
   * The npm packages from dependencies.json that this project needs.
   */
  _dependencies() {
    const lists = readJsonCSafe(
      this,
      join(this._capRoot, "dependencies.json"),
      {},
    );
    const { dependencies, devDependencies } = dependenciesFor(
      lists,
      this.answers.features,
    );
    return {
      dependencies,
      devDependencies: devDependencies.filter(
        (spec) =>
          !(
            this._outerRepository && parseSpec(spec).name === "simple-git-hooks"
          ),
      ),
    };
  }

  async install() {
    if (this.options.skipInstall) {
      return;
    }

    this.log(chalk.bold("\n📦 Installing npm dependencies..."));
    await this._flushLog();
    // package.json already lists these packages, so npm keeps each one in its
    // section and only replaces the version range with the exact version.
    // typescript stays pinned in dependencies.json: `cds add typescript` asks for
    // the latest major, which typescript-eslint may not support yet (ERESOLVE).
    const { dependencies, devDependencies } = this._dependencies();
    spawnSyncOrThrow(
      this,
      "npm",
      ["install", "--save-exact", ...dependencies, ...devDependencies],
      undefined,
      `npm install failed in ${this.destinationPath()}, see its output above. The project files are complete: fix the problem and run \`npm install\`${this._outerRepository ? "" : " and `npx simple-git-hooks`"} there.`,
    );
  }

  async end() {
    // Only the generated scripts/ folder needs this; scanning the whole
    // project would also walk node_modules.
    const scriptsDir = this.destinationPath("scripts");
    if (os.platform() !== "win32" && fs.existsSync(scriptsDir)) {
      this.log(
        chalk.bold("\n🔧 Setting execute permissions for shell scripts..."),
      );

      this.spawnSync("find", [
        scriptsDir,
        "-name",
        "*.sh",
        "-exec",
        "chmod",
        "+x",
        "{}",
        ";",
      ]);
    }

    // simple-git-hooks needs the installed package on disk, so only wire up the
    // hooks when dependencies were actually installed.
    if (!this.options.skipInstall && !this._outerRepository) {
      this.log(chalk.bold("\n🪝  Initializing simple git hooks..."));
      await this._flushLog();
      spawnSyncOrThrow(
        this,
        "npx",
        ["simple-git-hooks"],
        undefined,
        `The pre-commit hook could not be set up. The project is complete otherwise: run \`npx simple-git-hooks\` in ${this.destinationPath()} to try again.`,
      );
    }

    this.log(chalk.bold.green("\n✅ CAP best practices applied."));
    const steps = [];
    if (this.options.skipInstall) {
      steps.push(
        `Run \`npm install\`${this._outerRepository ? "" : " and then `npx simple-git-hooks`"}: --skip-install left out the packages and the pre-commit hook.`,
      );
    }
    steps.push("Review/commit the changes.");
    if (this.answers.npmFeedsString) {
      steps.push(
        "Set the PAT env vars of the npm feeds (e.g. PAT_MYORG) via containerEnv or VS Code secrets, or let the dev container ask for them.",
      );
    }
    if (this.answers.useAzureDevOps) {
      steps.push(
        [
          "Configure Azure DevOps branch policies and pipeline:",
          "   a) Review/edit scripts/setup-azure-devops/azure-devops.env if needed",
          "   b) Ensure you're logged in to Azure CLI: az login --allow-no-subscriptions",
          "   c) Run the setup script: bash scripts/setup-azure-devops/setup.sh",
          "   d) See scripts/setup-azure-devops/README.md for detailed instructions",
        ].join("\n"),
      );
    }
    this.log("Next steps:");
    steps.forEach((step, index) => this.log(`${index + 1}) ${step}`));
  }
}
