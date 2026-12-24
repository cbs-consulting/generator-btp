import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { isNewer } from "../scripts/is-newer-version.mjs";

const script = fileURLToPath(
  new URL("../scripts/is-newer-version.mjs", import.meta.url),
);

describe("is-newer-version", () => {
  it("orders versions as semantic versioning does", () => {
    // Lowest first; the pre-release chain is the example from semver.org.
    const ordered = [
      "0.9.9",
      "1.0.0-alpha",
      "1.0.0-alpha.1",
      "1.0.0-alpha.beta",
      "1.0.0-beta",
      "1.0.0-beta.2",
      "1.0.0-beta.11",
      "1.0.0-rc.1",
      "1.0.0",
      "1.0.1",
      "1.9.0",
      "1.10.0",
      "2.0.0-rc.1",
      "2.0.0",
    ];
    for (const [i, lower] of ordered.entries()) {
      for (const higher of ordered.slice(i + 1)) {
        expect(isNewer(higher, lower), `${higher} > ${lower}`).toBe(true);
        expect(isNewer(lower, higher), `${lower} > ${higher}`).toBe(false);
      }
    }
  });

  it("does not count the same version or build metadata as newer", () => {
    expect(isNewer("1.6.0", "1.6.0")).toBe(false);
    expect(isNewer("1.6.0+build.2", "1.6.0+build.1")).toBe(false);
  });

  it("rejects what is not a semantic version", () => {
    expect(() => isNewer("1.6", "1.5.0")).toThrow("Not a semantic version");
  });

  it("answers with its exit code on the command line", () => {
    const run = (a, b) => spawnSync(process.execPath, [script, a, b]).status;
    expect(run("1.7.0-beta.1", "1.6.0")).toBe(0);
    expect(run("1.6.0-beta.1", "1.6.0")).toBe(1);
  });
});
