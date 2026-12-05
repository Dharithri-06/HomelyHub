// Windows filesystem compatibility - regression tests.
//
// The integration suite used to fail on Windows with:
//
//   ENOENT ... E:\E:\Placement%20Section\...\backend\tests\setup\tmp-uploads
//
// Two mistakes produced that path:
//   1. `new URL("./tmp-uploads", import.meta.url).pathname` - on
//      Windows the pathname of a file: URL is "/E:/Placement%20...",
//      i.e. a leading slash AND percent-encoding that is never
//      decoded.
//   2. `path.resolve` then prepends the current drive: "\E:\..."
//      resolves against "E:\" into "E:\E:\...", and the "%20" stays
//      because pathname does not decode.
//
// The fix everywhere is fileURLToPath(), which returns a real
// filesystem path on every platform and decodes percent-encoding.
// These tests pin both halves: the helper behaviour, and a source
// scan that fails if the old pattern is ever reintroduced.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";
import { isMainModule } from "../../src/utils/isMain.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

// The Windows bug report, verbatim (minus drive letters of the
// original machine): pathname keeps %20, win32 resolve duplicates
// the drive. This documents WHY the source scan below exists.
const BUGGY_BASE = new URL(
  "file:///E:/Placement%20Section/EMERTXE%20internship/Homelyhub/backend/tests/setup/env.js",
);

describe("file URL to filesystem path conversion", () => {
  it("fileURLToPath decodes percent-encoding (pathname does not)", () => {
    const viaHelper = fileURLToPath(BUGGY_BASE);
    assert.equal(viaHelper.includes("%20"), false, "spaces must be decoded");
    assert.match(viaHelper, /Placement Section/);

    const viaPathname = new URL(BUGGY_BASE).pathname;
    assert.equal(viaPathname.includes("%20"), true, "this is the bug fileURLToPath fixes");
  });

  it("the old .pathname pipeline reproduces the reported Windows ENOENT path", () => {
    // Kept as a living description of the defect: if this ever stops
    // reproducing, the source scan below may be obsolete - but until
    // then it explains what must never come back.
    const fromCwd = path.win32.resolve(
      "E:\\Placement Section\\EMERTXE internship\\Homelyhub\\backend\\tests\\setup",
      new URL(BUGGY_BASE).pathname,
    );
    assert.equal(
      fromCwd,
      "E:\\E:\\Placement%20Section\\EMERTXE%20internship\\Homelyhub\\backend\\tests\\setup\\env.js",
    );
  });

  it("a converted path survives path.resolve unchanged (idempotent)", () => {
    const converted = fileURLToPath(new URL("./tmp-uploads", BUGGY_BASE));
    assert.equal(path.isAbsolute(converted), true, "must be absolute");
    assert.equal(path.resolve(converted), path.resolve(path.resolve(converted)));
    assert.equal(converted.includes("%"), false, "no percent-encoding may survive");
  });

  it("tests/setup/env.js publishes a clean absolute UPLOADS_DIR", async () => {
    // Importing the setup module is what every test process does
    // (via --import). Its UPLOADS_DIR must be a real path, decoded
    // and absolute, so app.js can mkdir it on any platform.
    await import("../setup/env.js");
    const uploadsDir = process.env.UPLOADS_DIR;
    assert.ok(uploadsDir, "UPLOADS_DIR must be set");
    assert.equal(path.isAbsolute(uploadsDir), true);
    assert.equal(uploadsDir.includes("%"), false, "percent-encoding leaks as literal folder names");
    assert.equal(path.resolve(uploadsDir), path.resolve(path.resolve(uploadsDir)));
    // and it can actually be created
    fs.mkdirSync(uploadsDir, { recursive: true });
    assert.equal(fs.existsSync(uploadsDir), true);
  });
});

describe("isMainModule (seed / create-admin entry check)", () => {
  it("matches when node ran the script, even with spaces in the path", () => {
    const script = path.join(REPO_ROOT, "dir with spaces", "scripts", "seed.js");
    assert.equal(isMainModule(pathToFileURL(script).href, script), true);
  });

  it("does not match a different file or a missing argv", () => {
    const script = path.join(REPO_ROOT, "scripts", "seed.js");
    const other = path.join(REPO_ROOT, "scripts", "other.js");
    assert.equal(isMainModule(pathToFileURL(other).href, script), false);
    assert.equal(isMainModule(pathToFileURL(script).href, undefined), false);
  });
});

// ------------------------------------------------------------
//  Source scan: the two Windows-breaking patterns must not exist
//  anywhere in the repository's source files.
// ------------------------------------------------------------
const SOURCE_EXTENSIONS = new Set([".js", ".mjs", ".cjs", ".jsx"]);
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "coverage",
  ".qa-out",
  "e2e-report",
  "playwright-report",
  "test-results",
  ".embedded-db",
  ".testdb",
  "tmp-uploads",
]);

// Built by concatenation so this file's own source cannot match.
const PATTERN_PATHNAME = new RegExp(
  "new URL" + "\\([^)]*import\\.meta\\.url[^)]*\\)" + "\\s*\\.pathname",
);
const PATTERN_FILE_SCHEME = new RegExp(
  "`file://\\$\\{" + "process\\.argv\\[1\\]" + "\\}`",
);

const listSourceFiles = (dir, out = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      listSourceFiles(path.join(dir, entry.name), out);
    } else if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
};

describe("source scan: no platform-unsafe URL conversions", () => {
  const roots = [
    "backend/src",
    "backend/tests",
    "backend/tools",
    "backend/scripts",
    "Frontend/src",
    "Frontend/tests",
    "Frontend/e2e",
    "Frontend/qa",
    "scripts",
  ]
    .map((rel) => path.join(REPO_ROOT, rel))
    .filter((p) => fs.existsSync(p));

  const files = roots.flatMap((root) => listSourceFiles(root));

  it("scans a meaningful number of source files", () => {
    assert.ok(files.length > 50, `only found ${files.length} files to scan`);
  });

  it("never converts a file URL with .pathname (breaks Windows: E:\\E:\\... and %20)", () => {
    const offenders = files.filter(
      (file) =>
        PATTERN_PATHNAME.test(fs.readFileSync(file, "utf8")) &&
        !file.endsWith("windowsPaths.test.js"),
    );
    assert.deepEqual(
      offenders,
      [],
      `use fileURLToPath() instead of .pathname in: ${offenders.join(", ")}`,
    );
  });

  it("never builds a file:// URL by string concatenation (breaks Windows and spaces)", () => {
    const offenders = files.filter(
      (file) =>
        PATTERN_FILE_SCHEME.test(fs.readFileSync(file, "utf8")) &&
        !file.endsWith("windowsPaths.test.js"),
    );
    assert.deepEqual(
      offenders,
      [],
      "use pathToFileURL() instead of a file:// template string in: " +
        offenders.join(", "),
    );
  });
});
