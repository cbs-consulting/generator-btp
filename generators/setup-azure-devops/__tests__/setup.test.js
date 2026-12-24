import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "vitest";
import * as helpers from "yeoman-test";

const __dirname = dirname(fileURLToPath(import.meta.url));

// Generates the setup files and runs setup.sh with fake-az.mjs as the Azure CLI.
describe("setup.sh", { timeout: 60_000 }, () => {
  let root;
  let generated;

  beforeEach(() => {
    root = fs.mkdtempSync(join(tmpdir(), "setup-azure-devops-"));
  });

  afterEach(() => {
    generated.restore();
    fs.rmSync(root, { recursive: true, force: true });
  });

  const envFile = () =>
    join(root, "project/scripts/setup-azure-devops/azure-devops.env");
  const stateFile = () => join(root, "state.json");
  const readState = () => JSON.parse(fs.readFileSync(stateFile(), "utf8"));

  function git(...args) {
    return execFileSync("git", args, {
      encoding: "utf8",
      env: gitEnv(),
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  }

  // Keeps the developer's own git settings out of the tests. The default branch
  // of git differs from the branch that setup.sh has to create.
  function gitEnv() {
    const config = join(root, "gitconfig");
    fs.writeFileSync(
      config,
      "[init]\n\tdefaultBranch = master\n[user]\n\tname = Test\n\temail = test@example.com\n",
    );
    return {
      ...process.env,
      GIT_CONFIG_GLOBAL: config,
      GIT_CONFIG_NOSYSTEM: "1",
    };
  }

  async function prepare({
    answers = {},
    pipelineFile = "azure-pipelines.yaml",
    emptyRepo = false,
    state = {},
  } = {}) {
    const project = join(root, "project");
    generated = await helpers
      .run(join(__dirname, "../index.js"))
      .inDir(project)
      .withOptions({
        skipInstall: true,
        answers: JSON.stringify({
          projectName: "Book Shop",
          azureRepoUrl:
            "https://acme@dev.azure.com/acme/My%20Project/_git/shop",
          ...answers,
        }),
      });

    if (pipelineFile) {
      fs.writeFileSync(join(project, pipelineFile), "steps: []\n");
    }

    const gitDir = join(root, "remote.git");
    git("init", "--bare", gitDir);
    if (!emptyRepo) {
      const clone = join(root, "clone");
      git("clone", gitDir, clone);
      git("-C", clone, "commit", "--allow-empty", "-m", "Initial commit");
      git("-C", clone, "push", "origin", "HEAD:refs/heads/main");
    }

    fs.writeFileSync(
      stateFile(),
      JSON.stringify({
        gitDir,
        defaultBranch: "refs/heads/main",
        pipelines: [],
        policies: [],
        calls: [],
        ...state,
      }),
    );

    const bin = join(root, "bin");
    fs.mkdirSync(bin);
    fs.writeFileSync(
      join(bin, "az"),
      `#!/bin/sh\nexec "${process.execPath}" "${join(__dirname, "fake-az.mjs")}" "$@"\n`,
      { mode: 0o755 },
    );
  }

  function runSetup({ input = "" } = {}) {
    const { status, stdout, stderr } = spawnSync(
      "bash",
      [join(dirname(envFile()), "setup.sh")],
      {
        cwd: root,
        encoding: "utf8",
        input,
        env: {
          ...gitEnv(),
          PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}`,
          FAKE_AZ_STATE: stateFile(),
        },
      },
    );
    return { status, output: stdout + stderr };
  }

  const policies = () =>
    readState().policies.map(({ branch, kind }) => `${branch}: ${kind}`);

  it("creates the branch, the pipeline and all policies", async () => {
    await prepare();

    const { status, output } = runSetup();

    expect(output).toContain("Azure DevOps setup completed successfully!");
    expect(status).toBe(0);
    expect(policies()).toEqual([
      "main: approver-count",
      "main: build",
      "main: merge-strategy",
      "development: build",
      "development: merge-strategy",
    ]);
    const { pipelines, calls, defaultBranch } = readState();
    expect(pipelines).toMatchObject([
      { name: "book-shop", process: { yamlFilename: "azure-pipelines.yaml" } },
    ]);
    expect(defaultBranch).toBe("refs/heads/development");
    expect(
      calls.find(({ command }) => command === "devops configure").options,
    ).toEqual({
      defaults: [
        "organization=https://dev.azure.com/acme",
        "project=My Project",
      ],
    });
    expect(output).toContain(
      "https://dev.azure.com/acme/My%20Project/_build?definitionId=5",
    );
  });

  it("changes nothing when it runs again", async () => {
    await prepare();
    runSetup();
    const first = readState();

    const { status, output } = runSetup();

    expect(status).toBe(0);
    expect(output).toContain(
      "The merge type policy already exists for 'development' (Policy ID: 104)",
    );
    const second = readState();
    expect(second.policies).toEqual(first.policies);
    expect(second.pipelines).toEqual(first.pipelines);
  });

  it("creates no pipeline and no policies without a pipeline file", async () => {
    await prepare({ pipelineFile: null });

    const { status, output } = runSetup();

    expect(status).toBe(1);
    expect(output).toContain("Pipeline file not found: azure-pipelines.yaml");
    expect(readState()).toMatchObject({ pipelines: [], policies: [] });
  });

  it("stops when the existing pipeline uses another file", async () => {
    await prepare({
      state: {
        pipelines: [
          {
            id: 7,
            name: "book-shop",
            process: { type: 2, yamlFilename: "azure-pipelines.yml" },
          },
        ],
      },
    });

    const { status, output } = runSetup();

    expect(status).toBe(1);
    expect(output).toContain(
      "az pipelines update --id 7 --yml-path 'azure-pipelines.yaml'",
    );
    expect(policies()).toEqual([]);
  });

  it("uses an existing classic pipeline, which has no file", async () => {
    await prepare({
      pipelineFile: null,
      state: {
        pipelines: [{ id: 7, name: "book-shop", process: { type: 1 } }],
      },
    });

    expect(runSetup().status).toBe(0);
    expect(policies()).toHaveLength(5);
  });

  it.each(["approver-count", "build", "merge-strategy"])(
    "stops with the error when the %s policy cannot be created",
    async (kind) => {
      await prepare({ state: { failPolicy: kind } });

      const { status, output } = runSetup();

      expect(status).toBe(1);
      expect(output).toContain("TF401027: You need the permission");
      expect(output).toMatch(/Could not create the .+ policy for 'main'/);
      expect(output).not.toContain("already exist");
      expect(output).not.toContain("completed successfully");
    },
  );

  it("names the actual default branch when it is not changed", async () => {
    await prepare({
      answers: { useBestPractices: false, setDevBranchAsDefault: false },
      state: { defaultBranch: "refs/heads/release" },
    });

    const { status, output } = runSetup();

    expect(status).toBe(0);
    expect(output).toContain("Default branch: release");
    expect(readState().defaultBranch).toBe("refs/heads/release");
  });

  it("requires no approval with 0 reviewers", async () => {
    await prepare({ answers: { useBestPractices: false, minReviewers: 0 } });

    expect(runSetup().status).toBe(0);
    expect(policies()).not.toContain("main: approver-count");
    expect(policies()).toHaveLength(4);
  });

  it("pushes the initial commit to the main branch, whatever git calls the local one", async () => {
    await prepare({ emptyRepo: true });

    const { status, output } = runSetup({ input: "y" });

    expect(output).toContain("Initial commit created and pushed to 'main'");
    expect(status).toBe(0);
    expect(
      git(
        "-C",
        join(root, "remote.git"),
        "for-each-ref",
        "--format=%(refname:short)",
      ).split("\n"),
    ).toEqual(["development", "main"]);
  });

  it("explains the initial commit when nobody can answer the question", async () => {
    await prepare({ emptyRepo: true });

    const { status, output } = runSetup();

    expect(status).toBe(1);
    expect(output).toContain("To manually create an initial commit:");
  });

  it("treats the settings as text, not as shell code", async () => {
    const marker = join(root, "executed");
    const pipelineName = `Bob's "CI" & $(touch ${marker}) \`touch ${marker}\` $HOME #1`;
    await prepare({ answers: { useBestPractices: false, pipelineName } });

    // Twice, so that the name is also looked up in a query
    expect(runSetup().status).toBe(0);
    expect(runSetup().status).toBe(0);

    expect(fs.existsSync(marker)).toBe(false);
    expect(readState().pipelines.map(({ name }) => name)).toEqual([
      pipelineName,
    ]);
  });

  it("reads edited settings: single quotes, no quotes, comments and CRLF", async () => {
    await prepare();
    fs.writeFileSync(
      envFile(),
      fs
        .readFileSync(envFile(), "utf8")
        .replace(/^PIPELINE_NAME=.*$/m, "PIPELINE_NAME='my # pipeline' # name")
        .replace(/^DEV_BRANCH=.*$/m, "DEV_BRANCH=dev  # short")
        .replace(/\n/g, "\r\n"),
    );

    expect(runSetup().status).toBe(0);

    expect(readState().pipelines[0].name).toBe("my # pipeline");
    expect(readState().defaultBranch).toBe("refs/heads/dev");
  });

  it.each([
    [
      "a missing setting",
      /^MIN_REVIEWERS=.*$/m,
      "",
      "MIN_REVIEWERS is not set",
    ],
    ["a broken line", /^MIN_REVIEWERS=/m, "MIN_REVIEWERS ", "Cannot read this"],
  ])("stops at %s", async (_case, search, replacement, message) => {
    await prepare();
    const settings = fs.readFileSync(envFile(), "utf8");
    fs.writeFileSync(envFile(), settings.replace(search, replacement));

    const { status, output } = runSetup();

    expect(status).toBe(1);
    expect(output).toContain(message);
    expect(policies()).toEqual([]);
  });
});
