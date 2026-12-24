import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as helpers from "yeoman-test";

const __dirname = dirname(fileURLToPath(import.meta.url));

// Generates a real project with `cds init` and `npm install`, like the "first
// commit" suite in index.test.js does with TypeScript.
describe("generator-btp:cap, a real JavaScript project", () => {
  let runResult;
  let cwd;

  const run = (command, ...args) => {
    // Without colors, so the output can be matched. Vitest sets FORCE_COLOR for
    // its workers, and any value of it, even 0, turns colors on.
    const env = { ...process.env, NO_COLOR: "1" };
    delete env.FORCE_COLOR;
    const { status, stdout, stderr } = spawnSync(command, args, {
      cwd,
      encoding: "utf8",
      env,
    });
    return { status, output: `${stdout}\n${stderr}` };
  };

  beforeAll(async () => {
    runResult = await helpers.run(join(__dirname, "../index.js")).withOptions({
      skipInstall: false,
      answers: JSON.stringify({
        targetDirectory: "Büro App",
        projectName: "Büro & Co: App",
        customerName: "Test Customer",
        cdsFeatures: ["mta", "xsuaa", "hana", "sqlite", "tiny-sample", "test"],
        useAzureDevOps: false,
      }),
    });
    cwd = runResult.generator.destinationRoot();
  }, 360000);

  afterAll(() => runResult?.restore());

  it("pins the tools to exact versions in their sections", () => {
    const { dependencies, devDependencies } = JSON.parse(
      fs.readFileSync(join(cwd, "package.json"), "utf8"),
    );
    expect(dependencies["@sap/cds"]).toMatch(/^\d+\.\d+\.\d+$/);
    expect(devDependencies.eslint).toMatch(/^\d+\.\d+\.\d+$/);
    expect(dependencies).not.toHaveProperty("eslint");
  });

  it("passes the linter", () => {
    const { status, output } = run("npm", "run", "lint");
    expect(status, output).toBe(0);
  }, 60000);

  it("passes its test", () => {
    const { status, output } = run("npm", "test");
    expect(output).toMatch(/Tests\s+1 passed/);
    expect(status, output).toBe(0);
  }, 60000);

  it("contains the service handler in the production build", () => {
    const { status, output } = run("npm", "run", "build");
    expect(status, output).toBe(0);
    expect(fs.existsSync(join(cwd, "gen/srv/srv/cat-service.js"))).toBe(true);
  }, 60000);
});
