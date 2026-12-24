// The CDS features the CAP generator offers, and what they mean for the files it
// writes itself. `cds init` only handles its own files, so the templates have to
// follow the same selection.

export const CDS_FEATURES = [
  { name: "typescript", value: "typescript", checked: true },
  { name: "mta", value: "mta", checked: true },
  { name: "xsuaa", value: "xsuaa", checked: true },
  { name: "ams", value: "ams", checked: false },
  { name: "ias", value: "ias", checked: false },
  { name: "hana", value: "hana", checked: true },
  { name: "sqlite", value: "sqlite", checked: true },
  { name: "html5-repo", value: "html5-repo", checked: true },
  { name: "tiny-sample", value: "tiny-sample", checked: true },
  { name: "http", value: "http", checked: true },
  { name: "test", value: "test", checked: true },
];

/**
 * Adjusts a selection that `cds init` accepts only in part.
 *
 * @param {string[]} selected
 * @returns {{ features: string[], notes: string[] }} the features to use, and
 *   what to tell the user about the ones that were added or left out
 */
export function resolveFeatures(selected) {
  let features = [...selected];
  const notes = [];

  // The tests that `cds add test` writes need a database. Without sqlite they
  // start the server but fail every request with "No database connection".
  if (features.includes("test") && !features.includes("sqlite")) {
    features.push("sqlite");
    notes.push(
      "Adding the sqlite feature as well: the tests from the test feature need a database to run.",
    );
  }

  // `cds add http` writes requests for the services of the project and fails
  // when there is none, which is the case without the sample.
  if (features.includes("http") && !features.includes("tiny-sample")) {
    features = features.filter((feature) => feature !== "http");
    notes.push(
      "Leaving out the http feature: it needs a service, and without tiny-sample the project has none yet. Run `cds add http` once you have added one.",
    );
  }

  return { features, notes };
}

/**
 * The arguments for `cds init`.
 *
 * @param {string} projectName - a name that `cds init` accepts, see `normalizeName`
 * @param {string[]} features
 * @returns {string[]}
 */
export function cdsInitArgs(projectName, features) {
  const args = ["init", projectName];
  // Only `typescript` tells `cds init` that this is a Node.js project. Without
  // it, `cds init` asks to decide between Node.js and Java, and fails.
  if (!features.includes("typescript")) {
    args.push("--nodejs");
  }
  if (features.length > 0) {
    // `cds init` adds the features in the given order, and http and test need the
    // service from tiny-sample, so an --answers file must not decide the order.
    const order = CDS_FEATURES.map(({ value }) => value);
    const sorted = [...features].sort(
      (a, b) => order.indexOf(a) - order.indexOf(b),
    );
    args.push("--add", sorted.join(","));
  }
  return args;
}

/**
 * The selection as flags for the templates.
 *
 * @param {string[]} features
 */
export function featureFlags(features) {
  const has = (feature) => features.includes(feature);
  return {
    typescript: has("typescript"),
    mta: has("mta"),
    xsuaa: has("xsuaa"),
    // `cds add ams` adds ias too.
    ias: has("ias") || has("ams"),
    ams: has("ams"),
    hana: has("hana"),
    html5Repo: has("html5-repo"),
    sample: has("tiny-sample"),
    test: has("test"),
  };
}

/**
 * Whether a template does not apply to the selected features.
 *
 * @param {string} fileName - template-relative path using `/` separators
 * @param {ReturnType<typeof featureFlags>} flags
 * @returns {boolean}
 */
export function skipTemplate(fileName, flags) {
  if (fileName === "mta.yaml" || fileName.startsWith("mta-ext/")) {
    return !flags.mta;
  }
  if (fileName === "scripts/create-own-hdi-container.sh") {
    return !flags.hana;
  }
  // The handler and the test belong to the service from tiny-sample.
  if (fileName.startsWith("srv/")) {
    return !flags.sample;
  }
  if (fileName.startsWith("test/")) {
    return !flags.sample || !flags.test;
  }
  if (/^tsconfig.*\.json$/.test(fileName)) {
    return !flags.typescript;
  }
  return false;
}

/**
 * The dependencies.json entries that apply to the selected features.
 *
 * @param {{ dependencies?: string[], devDependencies?: string[] }} lists
 * @param {ReturnType<typeof featureFlags>} flags
 * @returns {{ dependencies: string[], devDependencies: string[] }}
 */
export function dependenciesFor(lists, flags) {
  const onlyTypescript = ["typescript", "typescript-eslint"];
  const applies = (spec) =>
    flags.typescript || !onlyTypescript.includes(parseSpec(spec).name);
  const devDependencies = (lists.devDependencies ?? []).filter(applies);
  if (flags.test && !flags.sample) {
    // `cds add test` only adds the test library when there is a service to test.
    devDependencies.push("@cap-js/cds-test@1");
  }
  return {
    dependencies: (lists.dependencies ?? []).filter(applies),
    devDependencies,
  };
}

/**
 * Splits an npm package spec such as `@sap/cds@10` into name and version.
 *
 * @param {string} spec
 * @returns {{ name: string, version: string }}
 */
export function parseSpec(spec) {
  const at = spec.indexOf("@", 1);
  return at === -1
    ? { name: spec, version: "latest" }
    : { name: spec.slice(0, at), version: spec.slice(at + 1) };
}

/**
 * Removes the scripts and settings that do not apply to the selected features
 * from the merged package.json.
 *
 * @param {object} pkg - changed in place
 * @param {ReturnType<typeof featureFlags>} flags
 */
export function adaptPackageJson(pkg, flags) {
  if (!flags.hana) {
    delete pkg.scripts.ownHDI;
    delete pkg.scripts["create-ownHDI"];
    delete pkg.scripts["deploy-ownHDI"];
  }
  if (!flags.mta) {
    delete pkg.scripts["deploy-dev"];
  }
  if (!flags.sample) {
    // ESLint fails when it finds no file to lint, as in a project without code.
    for (const [name, script] of Object.entries(pkg.scripts)) {
      pkg.scripts[name] = script.replace(
        /^eslint \./,
        "eslint . --no-error-on-unmatched-pattern",
      );
    }
  }
  if (flags.ams) {
    // AMS only runs without a binding when auth is "mocked", CAP's default for
    // tests, and asks for IAS credentials with any other kind.
    delete pkg.cds?.requires?.["[test]"]?.auth;
    if (flags.sample) {
      // Tests need the AMS policies on disk, which CAP generates from the model.
      pkg.scripts.pretest = "npx -p @sap/cds-dk cds build --for ams";
    }
  }
  if (!flags.typescript) {
    delete pkg.cds?.typer;
    // cds-tsx is cds with TypeScript support, and needs the tsx package.
    for (const [name, script] of Object.entries(pkg.scripts)) {
      pkg.scripts[name] = script.replace(/\bcds-tsx\b/g, "cds");
    }
  }
}
