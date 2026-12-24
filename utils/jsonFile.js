import fs from "node:fs";
import { parse, stringify } from "comment-json";
import union from "lodash.union";

// An empty file has no content to lose, so it counts as missing. A file that
// cannot be parsed must stop the run: treating it as empty would overwrite it
// and lose what is in it.
function parseJsonC(raw, filePath, defaults) {
  const text = raw.replace(/^\uFEFF/, "");
  if (text.trim() === "") {
    return defaults;
  }
  try {
    return parse(text);
  } catch (error) {
    throw new Error(
      `${filePath} has a syntax error on line ${error.line}. Fix the file and run the generator again.`,
      { cause: error },
    );
  }
}

// Read JSON (with comments) from generator source path. A missing file gives
// the defaults, a file with a syntax error throws.
function readJsonC(filePath, defaults) {
  if (!fs.existsSync(filePath)) {
    return defaults;
  }
  return parseJsonC(fs.readFileSync(filePath, "utf8"), filePath, defaults);
}

// Read JSON (with comments) from destination path using mem-fs or fs. A missing
// file gives the defaults, a file with a syntax error throws.
function readJsonCSafe(gen, destPath, defaults) {
  if (gen.fs.exists(destPath)) {
    return parseJsonC(gen.fs.read(destPath), destPath, defaults);
  }
  return readJsonC(destPath, defaults);
}

// Write an object from readJsonC or readJsonCSafe with its comments. They are
// kept as long as the object is changed in place, not merged into a new one.
function writeJsonC(gen, destPath, value) {
  gen.fs.write(destPath, `${stringify(value, null, 2)}\n`);
}

function mergeArray(objValue, srcValue) {
  if (Array.isArray(objValue)) {
    return union(objValue, srcValue); // merge without duplicates
  }
}

const PKG_KEY_ORDER = [
  "name",
  "version",
  "description",
  "main",
  "module",
  "scripts",
  "keywords",
  "author",
  "license",
  "dependencies",
  "devDependencies",
];

function sortPackageJson(pkg) {
  const sorted = {};
  for (const key of PKG_KEY_ORDER) {
    if (Object.prototype.hasOwnProperty.call(pkg, key)) {
      sorted[key] = pkg[key];
    }
  }
  for (const key of Object.keys(pkg)) {
    if (!PKG_KEY_ORDER.includes(key)) {
      sorted[key] = pkg[key];
    }
  }
  return sorted;
}

export { readJsonC, readJsonCSafe, writeJsonC, mergeArray, sortPackageJson };
