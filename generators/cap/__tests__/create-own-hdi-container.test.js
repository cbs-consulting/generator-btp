import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const template = fileURLToPath(
  new URL("../templates/scripts/create-own-hdi-container.sh", import.meta.url),
);

// Runs the script against stand-ins for `cf` and `cds` that record their calls.
// `sleep` is replaced as well, so waiting for the container takes no time.
describe("create-own-hdi-container.sh", () => {
  let dir;

  const writeCommand = (name, body) =>
    fs.writeFileSync(join(dir, name), `#!/bin/bash\n${body}\n`, {
      mode: 0o755,
    });

  beforeEach(() => {
    dir = fs.mkdtempSync(join(os.tmpdir(), "own-hdi-"));
    fs.writeFileSync(
      join(dir, "script.sh"),
      fs
        .readFileSync(template, "utf8")
        .replaceAll("<%= projectNameNormalized %>", "my-app"),
    );
    // `cf service` fails until the instance is created, then reports the
    // statuses in $STATUSES one after the other.
    writeCommand(
      "cf",
      `echo "cf $*" >> "$DIR/calls"
case "$1" in
  target) printf 'API endpoint:   https://api.example.com\\nuser:           %s\\norg:            my-org\\n' "$CF_USER" ;;
  create-service) touch "$DIR/created" ;;
  service)
    [[ -f "$DIR/created" ]] || exit 1
    status="$(head -n 1 "$DIR/statuses")"
    [[ $(wc -l < "$DIR/statuses") -gt 1 ]] && sed -i.bak 1d "$DIR/statuses"
    printf 'name:   %s\\n   status:    %s\\n' "$2" "$status" ;;
esac`,
    );
    writeCommand("cds", `echo "cds $*" >> "$DIR/calls"`);
    writeCommand("sleep", `echo "sleep $*" >> "$DIR/calls"`);
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const run = (
    args = [],
    { user = "Jane.Doe@example.com", statuses = ["create succeeded"] } = {},
  ) => {
    fs.writeFileSync(join(dir, "statuses"), `${statuses.join("\n")}\n`);
    const result = spawnSync("bash", [join(dir, "script.sh"), ...args], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        DIR: dir,
        CF_USER: user,
      },
    });
    const callsFile = join(dir, "calls");
    const calls = fs.existsSync(callsFile)
      ? fs.readFileSync(callsFile, "utf8").trim().split("\n")
      : [];
    return { ...result, calls };
  };

  it("names the container after the Cloud Foundry user", () => {
    const { status, stderr, calls } = run();
    expect(status, stderr).toBe(0);
    expect(calls).toContain(
      "cf create-service hana hdi-shared my-app-db-jane-doe",
    );
    expect(calls).toContain("cds bind db --to my-app-db-jane-doe --for ownHDI");
  });

  it("uses a name and target that are passed in", () => {
    const { status, calls } = run(["my-own-db", "--org", "o", "--space", "s"]);
    expect(status).toBe(0);
    expect(calls).toContain("cf target -o o -s s");
    expect(calls).toContain("cds bind db --to my-own-db --for ownHDI");
  });

  it("refuses the shared container of the deployed app", () => {
    const { status, stderr, calls } = run(["my-app-db-service"]);
    expect(status).toBe(1);
    expect(stderr).toContain("shared database");
    expect(calls).toEqual([]);
  });

  it("asks for a name when the user is unknown", () => {
    const { status, stderr, calls } = run([], { user: "" });
    expect(status).toBe(1);
    expect(stderr).toContain("Pass a service instance name");
    expect(calls).toEqual(["cf target"]);
  });

  it("waits until the container is ready before it binds", () => {
    const { status, calls } = run([], {
      statuses: [
        "create in progress",
        "create in progress",
        "create succeeded",
      ],
    });
    expect(status).toBe(0);
    expect(calls.filter((call) => call.startsWith("sleep"))).toHaveLength(2);
    expect(calls.at(-1)).toMatch(/^cds bind/);
  });

  it("stops when the container could not be created", () => {
    const { status, stderr, calls } = run([], { statuses: ["create failed"] });
    expect(status).toBe(1);
    expect(stderr).toContain("create failed");
    expect(calls.some((call) => call.startsWith("cds"))).toBe(false);
  });
});
