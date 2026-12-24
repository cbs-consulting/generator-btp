import fs from "node:fs";
import os from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import assert from "yeoman-assert";
import * as helpers from "yeoman-test";
import { parse } from "yaml";
import {
  CDS_FEATURES,
  cdsInitArgs,
  parseSpec,
  resolveFeatures,
} from "../features.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

const DEFAULTS = CDS_FEATURES.filter(({ checked }) => checked).map(
  ({ value }) => value,
);
const without = (...features) =>
  DEFAULTS.filter((feature) => !features.includes(feature));

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const readYaml = (file) => parse(fs.readFileSync(file, "utf8"));

describe("resolveFeatures", () => {
  it("keeps a selection that works", () => {
    expect(resolveFeatures(DEFAULTS)).toEqual({
      features: DEFAULTS,
      notes: [],
    });
  });

  it("adds sqlite for the tests", () => {
    const { features, notes } = resolveFeatures(["tiny-sample", "test"]);
    expect(features).toEqual(["tiny-sample", "test", "sqlite"]);
    expect(notes).toHaveLength(1);
  });

  it("leaves out http when there is no service to send requests to", () => {
    const { features, notes } = resolveFeatures(["typescript", "http"]);
    expect(features).toEqual(["typescript"]);
    expect(notes[0]).toContain("cds add http");
  });
});

describe("cdsInitArgs", () => {
  it("says that a project without TypeScript is a Node.js project", () => {
    expect(cdsInitArgs("shop", ["hana"])).toEqual([
      "init",
      "shop",
      "--nodejs",
      "--add",
      "hana",
    ]);
    expect(cdsInitArgs("shop", ["typescript"])).not.toContain("--nodejs");
  });

  it("adds the sample before the features that need its service", () => {
    expect(
      cdsInitArgs("shop", ["http", "test", "tiny-sample", "typescript"]).at(-1),
    ).toBe("typescript,tiny-sample,http,test");
  });

  it("leaves out --add when no feature is left", () => {
    expect(cdsInitArgs("shop", [])).toEqual(["init", "shop", "--nodejs"]);
  });
});

describe("parseSpec", () => {
  it.each([
    ["vitest", "vitest", "latest"],
    ["eslint@10", "eslint", "10"],
    ["@sap/cds", "@sap/cds", "latest"],
    ["@sap/cds@^10.1", "@sap/cds", "^10.1"],
  ])("splits %s", (spec, name, version) => {
    expect(parseSpec(spec)).toEqual({ name, version });
  });
});

describe("generator-btp:cap with other answers than the defaults", () => {
  let runResult;

  afterEach(() => runResult?.restore());

  // Runs the generator without real commands. `onSpawn` can answer for one.
  const generate = async (
    answers,
    { onSpawn = () => undefined, options = {} } = {},
  ) => {
    const spawnCalls = [];
    runResult = await helpers
      .run(join(__dirname, "../index.js"))
      .withOptions({
        skipInstall: true,
        answers: JSON.stringify({ useAzureDevOps: false, ...answers }),
        ...options,
      })
      .withSpawnMock((method, command, args, opts) => {
        spawnCalls.push({ command, args, opts });
        return onSpawn(command, args, opts);
      });
    return spawnCalls;
  };

  it("writes a JavaScript project without the typescript feature", async () => {
    await generate({ cdsFeatures: without("typescript") });

    assert.file(["srv/cat-service.js", "test/CatalogService.test.js"]);
    assert.noFile([
      "srv/cat-service.ts",
      "test/CatalogService.test.ts",
      "tsconfig.json",
    ]);
    assert.noFileContent("srv/cat-service.js", "override");
    assert.fileContent("eslint.config.mjs", "eslint/cap/js/");
    assert.fileContent("vitest.config.mjs", "test/**/*.test.js");
    assert.noFileContent("vitest.config.mjs", "tsx");

    const { devDependencies, scripts, cds } = readJson("package.json");
    expect(devDependencies).not.toHaveProperty("typescript");
    expect(devDependencies).not.toHaveProperty("typescript-eslint");
    expect(devDependencies).toHaveProperty("eslint");
    expect(scripts.ownHDI).toContain(" cds watch");
    expect(cds).not.toHaveProperty("typer");
  });

  it("writes a TypeScript project with the typescript feature", async () => {
    await generate({ cdsFeatures: DEFAULTS });

    assert.file([
      "srv/cat-service.ts",
      "test/CatalogService.test.ts",
      "tsconfig.json",
    ]);
    assert.fileContent("srv/cat-service.ts", "override init()");
    assert.fileContent("eslint.config.mjs", "eslint/cap/ts/");
    assert.fileContent("vitest.config.mjs", "'--import', 'tsx'");
  });

  it("writes no handler and no test without the sample service", async () => {
    await generate({ cdsFeatures: without("tiny-sample") });

    assert.noFile(["srv/cat-service.ts", "test/CatalogService.test.ts"]);
    // `npm test` and `npm run lint` must pass while there is nothing to check.
    assert.fileContent("vitest.config.mjs", "passWithNoTests: true");
    const { devDependencies, scripts } = readJson("package.json");
    expect(scripts.lint).toContain("--no-error-on-unmatched-pattern");
    // `cds init` leaves this out when it finds no service.
    expect(devDependencies).toHaveProperty("@cap-js/cds-test");
  });

  it("writes the handler but no test without the test feature", async () => {
    await generate({ cdsFeatures: without("test") });

    assert.file(["srv/cat-service.ts"]);
    assert.noFile(["test/CatalogService.test.ts"]);
  });

  it("writes no deployment files without mta", async () => {
    await generate({
      cdsFeatures: without("mta"),
      useAzureDevOps: true,
      azureRepoUrl: "https://dev.azure.com/org/project/_git/repo",
    });

    assert.noFile(["mta.yaml", "mta-ext/dev.mtaext"]);
    expect(readJson("package.json").scripts).not.toHaveProperty("deploy-dev");
    assert.noFileContent("azure-pipelines.yaml", "mbt");
    expect(readYaml("azure-pipelines.yaml").steps.at(-1).script).toBe(
      "npm run build",
    );
  });

  it("writes no HANA scripts and parameters without hana", async () => {
    await generate({ cdsFeatures: without("hana") });

    assert.noFile(["scripts/create-own-hdi-container.sh"]);
    assert.noFileContent("mta-ext/dev.mtaext", "schema:");
    expect(readYaml("mta.yaml").parameters).not.toHaveProperty("schema");
    expect(Object.keys(readJson("package.json").scripts)).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/ownHDI/)]),
    );
  });

  it("gives AMS what it needs to run in tests", async () => {
    await generate({ cdsFeatures: [...DEFAULTS, "ams"] });

    const { cds, scripts } = readJson("package.json");
    expect(cds.requires["[test]"]).not.toHaveProperty("auth");
    expect(scripts.pretest).toContain("--for ams");
    assert.fileContent("test/CatalogService.test.ts", "ams.whenReady");
  });

  describe("mta.yaml", () => {
    it.each([
      ["the defaults", DEFAULTS],
      ["ias instead of xsuaa", [...without("xsuaa"), "ias"]],
      ["ams", [...without("xsuaa"), "ams"]],
      ["xsuaa and ias", [...DEFAULTS, "ias"]],
      ["no authentication", without("xsuaa")],
      ["no hana", without("hana")],
      ["no html5-repo", without("html5-repo")],
      ["mta only", ["typescript", "mta"]],
    ])("only refers to things that exist with %s", async (_, cdsFeatures) => {
      await generate({ projectName: "Shop", cdsFeatures });
      const mta = readYaml("mta.yaml");
      const text = fs.readFileSync("mta.yaml", "utf8");

      const defined = [
        ...mta.modules,
        ...mta.modules.flatMap((module) => module.provides ?? []),
        ...mta.resources,
      ].map(({ name }) => name);
      const referenced = [...mta.modules, ...mta.resources].flatMap((entry) => [
        ...(entry.requires ?? []).map(({ name }) => name),
        ...(entry["deployed-after"] ?? []),
      ]);
      expect(defined).toEqual(expect.arrayContaining(referenced));
      expect(new Set(defined).size).toBe(defined.length);

      const uses = (...features) =>
        features.some((feature) => cdsFeatures.includes(feature));
      const services = mta.resources.map(
        ({ parameters }) => parameters.service,
      );
      expect(services.includes("xsuaa")).toBe(uses("xsuaa"));
      expect(text.includes("xs-security.json")).toBe(uses("xsuaa"));
      expect(services.includes("identity")).toBe(uses("ias", "ams"));
      expect(services.includes("hana")).toBe(uses("hana"));
      expect(text.includes("gen/db")).toBe(uses("hana"));
      expect(services.includes("html5-apps-repo")).toBe(uses("html5-repo"));
      expect(/html5/i.test(text)).toBe(uses("html5-repo"));
      expect(text.includes("gen/policies")).toBe(uses("ams"));

      // An extension may only set parameters that mta.yaml uses.
      const extension = readYaml("mta-ext/prod.mtaext");
      expect(extension.extends).toBe(mta.ID);
      for (const parameter of Object.keys(extension.parameters)) {
        expect(text).toMatch(new RegExp(`\\$\\{${parameter}\\}`));
      }
    });
  });

  describe("names with special characters", () => {
    const projectName = 'Büro: "Order" & Co.\\App';
    const customerName = "O'Brien & Söhne #1";

    it("gives valid files", async () => {
      await generate({ projectName, customerName });

      expect(readJson("package.json").name).toBe("buero-order-co-app");
      const mta = readYaml("mta.yaml");
      expect(mta.ID).toBe("buero-order-co-app");
      expect(mta.description).toBe(`MTA for ${projectName}`);
      expect(readYaml("mta-ext/dev.mtaext").parameters.schema).toBe(
        "BUERO_ORDER_CO_APP_DEV",
      );
      const devcontainer = fs.readFileSync(
        ".devcontainer/devcontainer.json",
        "utf8",
      );
      expect(devcontainer).toContain(
        `"name": ${JSON.stringify(`${customerName} - ${projectName}`)}`,
      );
      expect(devcontainer).toContain(
        '"--name=obrien-soehne-1.buero-order-co-app',
      );
    });

    it("refuses names and schemas that give no valid technical name", async () => {
      await expect(generate({ projectName: "日本" })).rejects.toThrow(
        '"projectName" is not valid',
      );
      await expect(generate({ dbSchema: "A: B" })).rejects.toThrow(
        '"dbSchema" is not valid',
      );
    });
  });

  it("refuses an unknown CDS feature by name", async () => {
    await expect(
      generate({ cdsFeatures: ["typescript", "hanna"] }),
    ).rejects.toThrow('"cdsFeatures" has unknown value(s) "hanna"');
  });

  it("adds private npm feeds to the dev container", async () => {
    await generate({
      npmFeeds: [
        { scope: "@acme", organization: "acme", project: "p", feed: "f" },
      ],
    });
    assert.fileContent(".devcontainer/devcontainer.json", "npm-feeds:1");
    assert.fileContent(".devcontainer/devcontainer.json", "|PAT_ACME");
  });

  describe("cds init", () => {
    const init = (command, args) => command === "cds" && args[0] === "init";

    it("runs outside the target folder, whose name it could refuse", async () => {
      let projectDir;
      await generate(
        { targetDirectory: "My Project", projectName: "Shop" },
        {
          onSpawn(command, args, opts) {
            if (!init(command, args)) return;
            projectDir = join(opts.cwd, args[1]);
            fs.mkdirSync(join(projectDir, "db/data"), { recursive: true });
            fs.writeFileSync(join(projectDir, "db/data/Books.csv"), "ID\n1\n");
            fs.writeFileSync(
              join(projectDir, "package.json"),
              JSON.stringify({ dependencies: { "@cap-js/hana": "^3" } }),
            );
          },
        },
      );

      expect(projectDir).toMatch(/[\\/]shop$/);
      expect(projectDir.startsWith(os.tmpdir())).toBe(true);
      expect(fs.existsSync(dirname(projectDir))).toBe(false);
      assert.file(["My Project/db/data/Books.csv"]);
      expect(readJson("My Project/package.json").dependencies).toHaveProperty(
        "@cap-js/hana",
      );
    });

    it("leaves nothing behind when it fails", async () => {
      let target;
      await expect(
        generate(
          {},
          {
            onSpawn(command, args) {
              if (!init(command, args)) return;
              target = process.cwd();
              throw new Error("Command failed with exit code 1");
            },
          },
        ),
      ).rejects.toThrow("`cds init` failed, see its output above.");
      expect(fs.readdirSync(target)).toEqual([]);
    });

    it("asks to install @sap/cds-dk only when cds is missing", async () => {
      await expect(
        generate(
          {},
          {
            onSpawn(command, args) {
              if (!init(command, args)) return;
              throw Object.assign(new Error("spawn cds"), { code: "ENOENT" });
            },
          },
        ),
      ).rejects.toThrow("npm install -g @sap/cds-dk");
    });
  });

  it("refuses a folder that already contains a project", async () => {
    const dir = fs.mkdtempSync(join(os.tmpdir(), "existing-"));
    try {
      fs.writeFileSync(join(dir, "package.json"), "{}");
      await expect(generate({ targetDirectory: dir })).rejects.toThrow(
        "already contains a project (package.json)",
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  describe("git repository", () => {
    const gitInit = ({ command, args }) =>
      command === "git" && args[0] === "init";

    it("is created for a project that is in none", async () => {
      expect((await generate({})).filter(gitInit)).toHaveLength(1);
      expect(readJson("package.json")).toHaveProperty("simple-git-hooks");
    });

    it("is not created inside another one, whose hooks stay as they are", async () => {
      const spawnCalls = await generate(
        {},
        {
          options: { skipInstall: false },
          onSpawn: (command, args) =>
            command === "git" && args[0] === "rev-parse"
              ? { exitCode: 0, stdout: "/repo\n" }
              : undefined,
        },
      );

      expect(spawnCalls.some(gitInit)).toBe(false);
      expect(spawnCalls.some(({ command }) => command === "npx")).toBe(false);
      const pkg = readJson("package.json");
      expect(pkg).not.toHaveProperty("simple-git-hooks");
      expect(pkg.devDependencies).not.toHaveProperty("simple-git-hooks");
      expect(JSON.stringify(pkg.scripts)).not.toContain("simple-git-hooks");
    });
  });

  it("lists the tools in package.json with --skip-install too", async () => {
    await generate({});
    const { dependencies, devDependencies } = readJson("package.json");
    expect(dependencies).toHaveProperty("@sap/cds");
    expect(devDependencies).toMatchObject({
      eslint: expect.any(String),
      vitest: expect.any(String),
      "lint-staged": expect.any(String),
      typescript: "6",
    });
  });
});
