import { spawnSync } from "node:child_process";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "yeoman-assert";
import * as helpers from "yeoman-test";
import fs from "node:fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Writes files, given as { "app/x/ui5.yaml": "text" or an object for JSON }.
function writeFiles(dir, files) {
  for (const [name, content] of Object.entries(files)) {
    const file = join(dir, name);
    fs.mkdirSync(dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      typeof content === "string" ? content : JSON.stringify(content, null, 2),
    );
  }
}

const UI5_YAML = `specVersion: "4.0"\nmetadata:\n  name: my.app\ntype: application\n`;

function loggedText(runResult) {
  return runResult.env.adapter.log.mock.calls
    .map((call) => (call.arguments ?? call).join(" "))
    .join("\n");
}

describe("generator-btp:ui5", () => {
  describe("with existing UI5 apps", () => {
    let runResult;

    beforeAll(async () => {
      runResult = await helpers
        .run(join(__dirname, "../index.js"))
        .withOptions({
          skipInstall: true,
        })
        .inTmpDir((dir) => {
          // Create mock UI5 app structure
          const appDir = join(dir, "app", "myui5app");
          fs.mkdirSync(appDir, { recursive: true });

          // Create a minimal ui5.yaml to mark it as a UI5 app
          fs.writeFileSync(
            join(appDir, "ui5.yaml"),
            `specVersion: "3.0"
            metadata:
            name: myui5app
            type: application
            `,
          );

          // Create initial package.json
          fs.writeFileSync(
            join(appDir, "package.json"),
            JSON.stringify(
              {
                name: "myui5app",
                version: "1.0.0",
                scripts: {},
              },
              null,
              2,
            ),
          );

          // Create initial tsconfig.json
          fs.writeFileSync(
            join(appDir, "tsconfig.json"),
            JSON.stringify(
              {
                compilerOptions: {
                  target: "es2020",
                },
              },
              null,
              2,
            ),
          );
        });
    });

    afterAll(() => {
      if (runResult) {
        runResult.restore();
      }
    });

    it("should detect UI5 apps", () => {
      expect(runResult.generator._detectedUi5Apps).toBeDefined();
      expect(runResult.generator._detectedUi5Apps.length).toBeGreaterThan(0);
    });

    it("should create eslint.config.mjs in UI5 app", () => {
      assert.file(["app/myui5app/eslint.config.mjs"]);
    });

    it("should create ui5lint.config.mjs in UI5 app", () => {
      assert.file(["app/myui5app/ui5lint.config.mjs"]);
    });

    it("should merge package.json with additions", () => {
      assert.file(["app/myui5app/package.json"]);
      const pkgPath = join(runResult.cwd, "app", "myui5app", "package.json");
      const pkgContent = JSON.parse(fs.readFileSync(pkgPath, "utf-8"));

      // Original fields should be preserved
      expect(pkgContent.name).toBe("myui5app");
      expect(pkgContent.version).toBe("1.0.0");

      // New scripts should be merged
      expect(pkgContent.scripts).toBeDefined();
      expect(pkgContent.scripts.lint).toBe("eslint .");
      expect(pkgContent.scripts["lint-fix"]).toBe("eslint . --fix");
      expect(pkgContent.scripts.ui5lint).toBe("ui5lint");

      // CDS configuration should be added
      expect(pkgContent.cds).toBeDefined();
      expect(pkgContent.cds.typer).toBeDefined();

      // Note: devDependencies are added by install() running `npm install
      // --save-dev` (covered separately in "installing UI5 dev dependencies"),
      // not by the additions merge — so they are intentionally not asserted here.
    });

    it("should update tsconfig.json with rootDirs", () => {
      assert.file(["app/myui5app/tsconfig.json"]);
      const tsPath = join(runResult.cwd, "app", "myui5app", "tsconfig.json");
      const tsContent = JSON.parse(fs.readFileSync(tsPath, "utf-8"));

      expect(tsContent.compilerOptions).toBeDefined();

      // Original compilerOptions should be preserved
      expect(tsContent.compilerOptions.target).toBe("es2020");

      // rootDirs should be added/merged
      expect(tsContent.compilerOptions.rootDirs).toBeDefined();
      expect(Array.isArray(tsContent.compilerOptions.rootDirs)).toBe(true);
      expect(tsContent.compilerOptions.rootDirs).toContain("./webapp");
      expect(tsContent.compilerOptions.rootDirs).toContain("../../@cds-models");
    });
  });

  describe("with multiple UI5 apps", () => {
    let runResult;

    beforeAll(async () => {
      runResult = await helpers
        .run(join(__dirname, "../index.js"))
        .withOptions({
          skipInstall: true,
        })
        .inTmpDir((dir) => {
          // Create two mock UI5 apps
          const app1Dir = join(dir, "app", "app1");
          const app2Dir = join(dir, "app", "app2");

          fs.mkdirSync(app1Dir, { recursive: true });
          fs.mkdirSync(app2Dir, { recursive: true });

          // Create ui5.yaml for both apps
          fs.writeFileSync(
            join(app1Dir, "ui5.yaml"),
            `specVersion: "3.0"
            metadata:
            name: app1
            type: application
            `,
          );
          fs.writeFileSync(
            join(app2Dir, "ui5.yaml"),
            `specVersion: "3.0"
            metadata:
            name: app2
            type: application
            `,
          );

          // Create package.json for both apps
          fs.writeFileSync(
            join(app1Dir, "package.json"),
            JSON.stringify({ name: "app1" }, null, 2),
          );
          fs.writeFileSync(
            join(app2Dir, "package.json"),
            JSON.stringify({ name: "app2" }, null, 2),
          );

          // Create tsconfig.json for both apps
          fs.writeFileSync(
            join(app1Dir, "tsconfig.json"),
            JSON.stringify({ compilerOptions: {} }, null, 2),
          );
          fs.writeFileSync(
            join(app2Dir, "tsconfig.json"),
            JSON.stringify({ compilerOptions: {} }, null, 2),
          );
        })
        .withSpawnMock((_method, command) => {
          if (command === "npm") {
            return;
          }
        });
    });

    afterAll(() => {
      if (runResult) {
        runResult.restore();
      }
    });

    it("should detect multiple UI5 apps", () => {
      expect(runResult.generator._detectedUi5Apps.length).toBe(2);
    });

    it("should create config files for app1", () => {
      assert.file([
        "app/app1/eslint.config.mjs",
        "app/app1/ui5lint.config.mjs",
      ]);
    });

    it("should create config files for app2", () => {
      assert.file([
        "app/app2/eslint.config.mjs",
        "app/app2/ui5lint.config.mjs",
      ]);
    });
  });

  describe("installing UI5 dev dependencies", () => {
    let runResult;
    const npmCalls = [];

    beforeAll(async () => {
      // yeoman-test defaults skipInstall to true, so opt in explicitly to let
      // install() run; the npm spawn is mocked so no real install happens.
      runResult = await helpers
        .run(join(__dirname, "../index.js"))
        .withOptions({
          skipInstall: false,
        })
        .inTmpDir((dir) => {
          const appDir = join(dir, "app", "myui5app");
          fs.mkdirSync(appDir, { recursive: true });
          fs.writeFileSync(
            join(appDir, "ui5.yaml"),
            `specVersion: "3.0"\nmetadata:\n  name: myui5app\ntype: application\n`,
          );
          fs.writeFileSync(
            join(appDir, "package.json"),
            JSON.stringify({ name: "myui5app" }, null, 2),
          );
          fs.writeFileSync(
            join(appDir, "tsconfig.json"),
            JSON.stringify({ compilerOptions: {} }, null, 2),
          );
        })
        // withSpawnMock's callback receives (methodName, command, args, options).
        .withSpawnMock((_method, command, args) => {
          if (command === "npm") {
            npmCalls.push(args);
          }
        });
    });

    afterAll(() => {
      if (runResult) {
        runResult.restore();
      }
    });

    it("runs npm install --save-dev with the configured dev dependencies", () => {
      const installCall = npmCalls.find((args) => args?.[0] === "install");
      expect(installCall).toBeDefined();
      expect(installCall).toContain("--save-dev");
      expect(installCall).toContain("--save-exact");
      expect(installCall).toContain("eslint@10");
      expect(installCall).toContain("@eslint/js@10");
      expect(installCall).toContain("typescript-eslint@8");
      expect(installCall).toContain("@ui5/linter@1");
    });
  });

  describe("without UI5 apps", () => {
    let runResult;

    beforeAll(async () => {
      runResult = await helpers
        .run(join(__dirname, "../index.js"))
        .withOptions({
          skipInstall: true,
        })
        .inTmpDir((dir) => {
          // Create app directory but no UI5 apps
          fs.mkdirSync(join(dir, "app"), { recursive: true });
        })
        .withSpawnMock((_method, command) => {
          if (command === "npm") {
            return;
          }
        });
    });

    afterAll(() => {
      if (runResult) {
        runResult.restore();
      }
    });

    it("should detect no UI5 apps", () => {
      expect(runResult.generator._detectedUi5Apps.length).toBe(0);
    });

    it("should not report success", () => {
      const logged = loggedText(runResult);
      expect(logged).toContain("No UI5 apps found");
      expect(logged).not.toContain("best practices applied");
    });
  });

  describe("with pre-existing rootDirs in tsconfig", () => {
    let runResult;

    beforeAll(async () => {
      runResult = await helpers
        .run(join(__dirname, "../index.js"))
        .withOptions({
          skipInstall: true,
        })
        .inTmpDir((dir) => {
          const appDir = join(dir, "app", "myui5app");
          fs.mkdirSync(appDir, { recursive: true });
          fs.writeFileSync(
            join(appDir, "ui5.yaml"),
            `specVersion: "3.0"\nmetadata:\n  name: myui5app\ntype: application\n`,
          );
          fs.writeFileSync(
            join(appDir, "package.json"),
            JSON.stringify({ name: "myui5app" }, null, 2),
          );
          // tsconfig already lists ./webapp — the addition also lists it, so the
          // union must not produce a duplicate entry.
          fs.writeFileSync(
            join(appDir, "tsconfig.json"),
            JSON.stringify(
              { compilerOptions: { rootDirs: ["./webapp"] } },
              null,
              2,
            ),
          );
        })
        .withSpawnMock((_method, command) => {
          if (command === "npm") {
            return;
          }
        });
    });

    afterAll(() => {
      if (runResult) {
        runResult.restore();
      }
    });

    it("should union rootDirs without duplicating existing entries", () => {
      const tsPath = join(runResult.cwd, "app", "myui5app", "tsconfig.json");
      const tsContent = JSON.parse(fs.readFileSync(tsPath, "utf-8"));

      expect(tsContent.compilerOptions.rootDirs).toEqual([
        "./webapp",
        "../../@cds-models",
      ]);
    });
  });

  describe("with tsconfig missing compilerOptions", () => {
    let runResult;

    beforeAll(async () => {
      runResult = await helpers
        .run(join(__dirname, "../index.js"))
        .withOptions({
          skipInstall: true,
        })
        .inTmpDir((dir) => {
          const appDir = join(dir, "app", "myui5app");
          fs.mkdirSync(appDir, { recursive: true });
          fs.writeFileSync(
            join(appDir, "ui5.yaml"),
            `specVersion: "3.0"\nmetadata:\n  name: myui5app\ntype: application\n`,
          );
          fs.writeFileSync(
            join(appDir, "package.json"),
            JSON.stringify({ name: "myui5app" }, null, 2),
          );
          // No compilerOptions key at all — the generator must create it.
          fs.writeFileSync(join(appDir, "tsconfig.json"), JSON.stringify({}));
        })
        .withSpawnMock((_method, command) => {
          if (command === "npm") {
            return;
          }
        });
    });

    afterAll(() => {
      if (runResult) {
        runResult.restore();
      }
    });

    it("should create compilerOptions and populate rootDirs", () => {
      const tsPath = join(runResult.cwd, "app", "myui5app", "tsconfig.json");
      const tsContent = JSON.parse(fs.readFileSync(tsPath, "utf-8"));

      expect(tsContent.compilerOptions).toBeDefined();
      expect(tsContent.compilerOptions.rootDirs).toContain("./webapp");
      expect(tsContent.compilerOptions.rootDirs).toContain("../../@cds-models");
    });
  });

  describe("with a JavaScript app", () => {
    let runResult;
    const npmCalls = [];

    beforeAll(async () => {
      runResult = await helpers
        .run(join(__dirname, "../index.js"))
        .withOptions({ skipInstall: false })
        .inTmpDir((dir) => {
          writeFiles(dir, {
            "app/js/ui5.yaml": UI5_YAML,
            "app/js/package.json": { name: "js" },
            "app/js/webapp/Component.js": "",
            // Earlier versions of the generator wrote this into every app.
            "app/js-again/ui5.yaml": UI5_YAML,
            "app/js-again/package.json": { name: "js-again" },
            "app/js-again/webapp/Component.js": "",
            "app/js-again/tsconfig.json": { compilerOptions: {} },
          });
        })
        .withSpawnMock((_method, command, args) => {
          if (command === "npm") {
            npmCalls.push(args);
          }
        });
    });

    afterAll(() => runResult?.restore());

    it.each(["js", "js-again"])("uses the JavaScript rules in %s", (app) => {
      assert.fileContent(
        `app/${app}/eslint.config.mjs`,
        "@cbs-consulting/tools/eslint/ui5/js/eslint.config.mjs",
      );
    });

    it("does not create a tsconfig.json", () => {
      assert.noFile("app/js/tsconfig.json");
    });

    it("does not install TypeScript packages", () => {
      expect(npmCalls).toHaveLength(2);
      expect(npmCalls.flat().join(" ")).not.toContain("typescript");
    });
  });

  describe("with different TypeScript versions", () => {
    let runResult;
    const installs = {};

    beforeAll(async () => {
      const app = (name, typescript) => ({
        [`app/${name}/ui5.yaml`]: UI5_YAML,
        [`app/${name}/webapp/Component.ts`]: "",
        [`app/${name}/package.json`]: {
          name,
          devDependencies: typescript ? { typescript } : {},
        },
      });
      runResult = await helpers
        .run(join(__dirname, "../index.js"))
        .withOptions({ skipInstall: false })
        .inTmpDir((dir) => {
          writeFiles(dir, {
            ...app("none"),
            ...app("five", "^5.9.0"),
            ...app("six", "6.0.3"),
            ...app("seven", "^7.1.0"),
            ...app("latest", "latest"),
            ...app("open", ">=5"),
          });
        })
        .withSpawnMock((_method, command, args, options) => {
          if (command === "npm") {
            installs[basename(options.cwd)] = args;
          }
        });
    });

    afterAll(() => runResult?.restore());

    it.each(["none", "seven", "latest", "open"])(
      "installs TypeScript 6 in app %s",
      (app) => {
        expect(installs[app]).toContain("typescript@6");
      },
    );

    it.each(["five", "six"])("keeps the TypeScript of app %s", (app) => {
      expect(installs[app]).toContain("typescript-eslint@8");
      expect(installs[app]).not.toContain("typescript@6");
    });

    it("says which version it replaces", () => {
      const logged = loggedText(runResult);
      expect(logged).toContain("seven: replacing TypeScript ^7.1.0");
      expect(logged).not.toContain("five: replacing");
    });
  });

  describe("with comments and a rootDir in tsconfig.json", () => {
    let runResult;

    beforeAll(async () => {
      runResult = await helpers
        .run(join(__dirname, "../index.js"))
        .withOptions({ skipInstall: true })
        .inTmpDir((dir) => {
          writeFiles(dir, {
            "app/a/ui5.yaml": UI5_YAML,
            "app/a/package.json": { name: "a" },
            "app/a/tsconfig.json": `{
  // Compiler settings
  "compilerOptions": {
    "rootDir": "./webapp",
    "strict": true // keep strict
  }
}`,
            "app/b/ui5.yaml": UI5_YAML,
            "app/b/package.json": { name: "b" },
            "app/b/tsconfig.json": { compilerOptions: { rootDir: "../.." } },
          });
        });
    });

    afterAll(() => runResult?.restore());

    it("keeps the comments", () => {
      assert.fileContent("app/a/tsconfig.json", "// Compiler settings");
      assert.fileContent("app/a/tsconfig.json", "// keep strict");
    });

    it("removes only a rootDir that excludes @cds-models", () => {
      assert.noFileContent("app/a/tsconfig.json", '"rootDir"');
      assert.fileContent("app/b/tsconfig.json", '"rootDir": "../.."');
    });
  });

  describe("with a syntax error in package.json", () => {
    it("stops, names the file and changes nothing", async () => {
      const broken = '{\n  "name": "b"\n  "version": "1.0.0"\n}';
      let dir;
      await expect(
        helpers
          .run(join(__dirname, "../index.js"))
          .withOptions({ skipInstall: true, force: true })
          .inTmpDir((tmpDir) => {
            dir = tmpDir;
            writeFiles(tmpDir, {
              "app/a/ui5.yaml": UI5_YAML,
              "app/a/package.json": { name: "a" },
              "app/b/ui5.yaml": UI5_YAML,
              "app/b/package.json": broken,
            });
          }),
      ).rejects.toThrow(/app.b.package\.json has a syntax error on line 3/);

      expect(fs.readFileSync(join(dir, "app/b/package.json"), "utf8")).toBe(
        broken,
      );
      expect(fs.existsSync(join(dir, "app/a/eslint.config.mjs"))).toBe(false);
    });
  });

  // Installs the real packages, so it also notices when a new release of
  // @cbs-consulting/tools or a linter breaks the generated configuration.
  describe("linting the generated apps", () => {
    let runResult;

    beforeAll(async () => {
      const manifest = {
        _version: "2.0.0",
        "sap.app": {
          id: "my.app",
          type: "application",
          applicationVersion: { version: "1.0.0" },
        },
        "sap.ui5": {
          dependencies: { minUI5Version: "1.136.0", libs: { "sap.m": {} } },
        },
      };
      runResult = await helpers
        .run(join(__dirname, "../index.js"))
        .withOptions({ skipInstall: false })
        .inTmpDir((dir) => {
          writeFiles(dir, {
            "app/js/ui5.yaml": UI5_YAML,
            "app/js/package.json": { name: "js", version: "1.0.0" },
            "app/js/webapp/manifest.json": manifest,
            "app/js/webapp/controller/Main.controller.js": `sap.ui.define(
    ["sap/ui/core/mvc/Controller", "sap/m/MessageToast"],
    (Controller, MessageToast) =>
        Controller.extend("my.app.controller.Main", {
            onPress() {
                MessageToast.show("Hello");
            },
        })
);
`,
            "app/ts/ui5.yaml": UI5_YAML,
            // The generator has to replace TypeScript 7, or npm install fails.
            "app/ts/package.json": {
              name: "ts",
              version: "1.0.0",
              devDependencies: {
                "@types/openui5": "^1.136.0",
                typescript: "^7.0.0",
              },
            },
            "app/ts/tsconfig.json": {
              compilerOptions: {
                target: "es2022",
                module: "es2022",
                moduleResolution: "bundler",
                skipLibCheck: true,
                strict: true,
                types: ["openui5"],
              },
              include: ["./webapp/**/*"],
            },
            "app/ts/webapp/manifest.json": manifest,
            "app/ts/webapp/controller/Main.controller.ts": `import MessageToast from "sap/m/MessageToast";
import Controller from "sap/ui/core/mvc/Controller";

/**
 * @namespace my.app.controller
 */
export default class Main extends Controller {
    public onPress(): void {
        MessageToast.show("Hello");
    }
}
`,
          });
        });
    }, 300_000);

    afterAll(() => runResult?.restore());

    const runScript = (app, script) =>
      spawnSync("npm", ["run", script], {
        cwd: join(runResult.cwd, "app", app),
        encoding: "utf8",
        shell: process.platform === "win32",
      });

    describe.each(["js", "ts"])("%s app", (app) => {
      it.each(["lint", "ui5lint"])(
        "passes npm run %s",
        (script) => {
          const { status, stdout, stderr } = runScript(app, script);
          expect(status, `${stdout}\n${stderr}`).toBe(0);
        },
        60_000,
      );

      it("reports a mistake with both linters", () => {
        writeFiles(join(runResult.cwd, "app", app), {
          [`webapp/Mistake.${app}`]: `var core = sap.ui.getCore();\ncore.attachInit(() => {});\n`,
        });
        const lint = runScript(app, "lint");
        expect(lint.status).toBe(1);
        expect(lint.stdout).toContain("no-var");
        const ui5lint = runScript(app, "ui5lint");
        expect(ui5lint.status).toBe(1);
        expect(ui5lint.stdout + ui5lint.stderr).toContain(`Mistake.${app}`);
      }, 60_000);
    });
  });
});
