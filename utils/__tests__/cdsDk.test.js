import { describe, expect, it } from "vitest";
import {
  CDS_DK_MAJOR,
  checkCdsDkVersion,
  parseCdsDkVersion,
} from "../cdsDk.js";

const versionOutput = (version) =>
  `\n  @sap/cds-dk (global)  ${version}   /usr/lib/node_modules/@sap/cds-dk\n  cds.home   /usr/lib/node_modules/@sap/cds-dk/node_modules/@sap/cds\n`;

const run = (spawnSync) => {
  const logs = [];
  checkCdsDkVersion({ spawnSync, log: (message) => logs.push(message) });
  return logs;
};

describe("parseCdsDkVersion", () => {
  it("reads a global and a local version", () => {
    expect(parseCdsDkVersion(versionOutput("10.2.1"))).toEqual({
      version: "10.2.1",
      major: 10,
    });
    expect(
      parseCdsDkVersion("  @sap/cds-dk   9.4.0   ./node_modules/@sap/cds-dk"),
    ).toEqual({ version: "9.4.0", major: 9 });
  });

  it("returns null when there is no version", () => {
    expect(parseCdsDkVersion(undefined)).toBeNull();
    expect(parseCdsDkVersion("something else")).toBeNull();
  });
});

describe("checkCdsDkVersion", () => {
  it("accepts the supported major version silently", () => {
    expect(
      run(() => ({ stdout: versionOutput(`${CDS_DK_MAJOR}.0.0`) })),
    ).toEqual([]);
  });

  it("stops when the version is too old and says how to update", () => {
    expect(() =>
      run(() => ({ stdout: versionOutput(`${CDS_DK_MAJOR - 1}.4.0`) })),
    ).toThrow(`npm install -g @sap/cds-dk@${CDS_DK_MAJOR}`);
  });

  it("only warns when the version is newer", () => {
    const logs = run(() => ({
      stdout: versionOutput(`${CDS_DK_MAJOR + 1}.0.0`),
    }));
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain(`${CDS_DK_MAJOR + 1}.0.0`);
  });

  it("leaves a missing cds command to `cds init`", () => {
    expect(
      run(() => {
        throw new Error("spawnSync cds ENOENT");
      }),
    ).toEqual([]);
  });
});
