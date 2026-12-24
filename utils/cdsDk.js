import chalk from "chalk";

// The major version of @sap/cds-dk that the CAP templates and
// generators/cap/dependencies.json are written for. `cds init` writes files that
// change between majors, so raise it together with "@sap/cds" there.
export const CDS_DK_MAJOR = 10;

/**
 * Reads the @sap/cds-dk version from the output of `cds --version`.
 *
 * @param {string|undefined} output
 * @returns {{version: string, major: number}|null} null if it is not in there
 */
export function parseCdsDkVersion(output) {
  const match = /@sap\/cds-dk\s+(?:\(global\)\s+)?((\d+)\.\d+\.\d+\S*)/.exec(
    output ?? "",
  );
  return match && { version: match[1], major: Number(match[2]) };
}

/**
 * Stops when the installed @sap/cds-dk is too old for the templates, and warns
 * when it is newer than the ones they were tested with. Does nothing if the
 * version cannot be read: a missing `cds` is reported by `cds init`.
 *
 * @param {object} generator - Yeoman generator (provides `spawnSync`, `log`)
 */
export function checkCdsDkVersion(generator) {
  let installed;
  try {
    const result = generator.spawnSync("cds", ["--version"], { stdio: "pipe" });
    installed = parseCdsDkVersion(result?.stdout);
  } catch {
    return;
  }
  if (!installed) {
    return;
  }

  const { version, major } = installed;
  const install = `npm install -g @sap/cds-dk@${CDS_DK_MAJOR}`;
  if (major < CDS_DK_MAJOR) {
    throw new Error(
      `@sap/cds-dk ${version} is too old, this generator needs version ${CDS_DK_MAJOR}. Update it and run the generator again:\n  ${install}`,
    );
  }
  if (major > CDS_DK_MAJOR) {
    generator.log(
      chalk.yellow(
        `⚠️  This generator was tested with @sap/cds-dk ${CDS_DK_MAJOR}, you have ${version}. If the project does not work, update the generator, or generate it again after: ${install}`,
      ),
    );
  }
}
