// Used by the Release workflow: exits with 0 when the first version is higher than the
// second by semantic versioning precedence (https://semver.org/#spec-item-11), with 1
// when it is not. Has no dependencies, so the publishing job can run it without
// installing any.
import { pathToFileURL } from "node:url";

const SEMVER =
  /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?$/;

function parse(version) {
  const match = SEMVER.exec(version);
  if (!match) {
    throw new Error(`Not a semantic version: "${version}"`);
  }
  const [, major, minor, patch, preRelease] = match;
  return {
    core: [major, minor, patch].map(Number),
    preRelease: preRelease ? preRelease.split(".") : [],
  };
}

function compareIdentifiers(a, b) {
  const [aNumeric, bNumeric] = [a, b].map((v) => /^\d+$/.test(v));
  if (aNumeric && bNumeric) {
    return Number(a) - Number(b);
  }
  if (aNumeric !== bNumeric) {
    return aNumeric ? -1 : 1;
  }
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

export function isNewer(candidate, current) {
  const a = parse(candidate);
  const b = parse(current);
  for (let i = 0; i < 3; i++) {
    if (a.core[i] !== b.core[i]) {
      return a.core[i] > b.core[i];
    }
  }
  // A release is higher than any of its pre-releases.
  if (!a.preRelease.length || !b.preRelease.length) {
    return !a.preRelease.length && b.preRelease.length > 0;
  }
  const shared = Math.min(a.preRelease.length, b.preRelease.length);
  for (let i = 0; i < shared; i++) {
    const difference = compareIdentifiers(a.preRelease[i], b.preRelease[i]);
    if (difference !== 0) {
      return difference > 0;
    }
  }
  return a.preRelease.length > b.preRelease.length;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [candidate, current] = process.argv.slice(2);
  process.exit(isNewer(candidate, current) ? 0 : 1);
}
