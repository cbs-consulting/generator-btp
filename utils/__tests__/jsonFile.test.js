import fs from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { readJsonC, readJsonCSafe, writeJsonC } from "../jsonFile.js";

describe("jsonFile", () => {
  let dir;
  let file;
  // The part of mem-fs-editor that the helpers use.
  const written = {};
  const gen = {
    fs: {
      exists: (path) => path in written || fs.existsSync(path),
      read: (path) => written[path] ?? fs.readFileSync(path, "utf8"),
      write: (path, content) => {
        written[path] = content;
      },
    },
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(join(os.tmpdir(), "json-file-"));
    file = join(dir, "package.json");
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  describe.each([
    ["readJsonC", (path, defaults) => readJsonC(path, defaults)],
    ["readJsonCSafe", (path, defaults) => readJsonCSafe(gen, path, defaults)],
  ])("%s", (_name, read) => {
    it("reads JSON with comments and a byte order mark", () => {
      fs.writeFileSync(file, '\uFEFF{\n  // comment\n  "name": "app"\n}');
      expect(read(file, {}).name).toBe("app");
    });

    it("returns the defaults for a missing or an empty file", () => {
      expect(read(file, { a: 1 })).toEqual({ a: 1 });
      fs.writeFileSync(file, "\n");
      expect(read(file, { a: 1 })).toEqual({ a: 1 });
    });

    it("throws with the file name and line for a syntax error", () => {
      fs.writeFileSync(file, '{\n  "name": "app"\n  "version": "1.0.0"\n}');
      expect(() => read(file, {})).toThrow(
        `${file} has a syntax error on line 3`,
      );
    });
  });

  it("writes an object back with its comments", () => {
    fs.writeFileSync(file, '{\n  // keep me\n  "a": 1 // and me\n}');
    const value = readJsonCSafe(gen, file, {});
    value.b = 2;
    writeJsonC(gen, file, value);
    expect(written[file]).toBe(
      '{\n  // keep me\n  "a": 1, // and me\n  "b": 2\n}\n',
    );
  });
});
