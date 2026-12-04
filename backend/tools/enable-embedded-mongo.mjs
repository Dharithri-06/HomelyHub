#!/usr/bin/env node
// ------------------------------------------------------------
//  enable-embedded-mongo.mjs - local test-environment helper
// ------------------------------------------------------------
//  The optional dev dependency `@0q/embedded-mongodb` ships a
//  pre-built MongoDB that is linked against glibc 2.38. On an
//  older host (glibc 2.36, as in some CI images) loading it
//  fails with:
//
//      version `GLIBC_2.38' not found
//
//  The only symbols pulled in from that version are the C23
//  integer parsing helpers (__isoc23_strtoul and friends).
//  This script rewrites the ELF version entries of the local
//  copy so those symbols are resolved by their classic C89
//  names, which every glibc provides. It touches nothing
//  outside node_modules and never runs as part of the app.
//
//  Usage:
//      node tools/enable-embedded-mongo.mjs
//      npm run test:api          # now runs instead of skipping
//
//  If you already have a MongoDB server, skip all of this and
//  set TEST_MONGO_URI instead - that is the supported path.
// ------------------------------------------------------------

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, copyFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const root = path.resolve(import.meta.dirname, "..");
const pkgDir = path.join(root, "node_modules", "@0q", "embedded-mongodb-linux-x64-gnu");

if (!existsSync(pkgDir)) {
  console.log("embedded-mongodb is not installed; nothing to do (set TEST_MONGO_URI instead).");
  process.exit(0);
}

const elfHash = (name) => {
  let h = 0;
  for (const ch of Buffer.from(name)) {
    h = (h << 4) + ch;
    const g = h & 0xf0000000;
    if (g) h ^= g >>> 24;
    h &= ~g & 0xffffffff;
  }
  return h;
};

const sections = (file) => {
  const out = execFileSync("readelf", ["-S", "-W", file], { encoding: "utf8" });
  const map = {};
  for (const line of out.split("\n")) {
    const m = line.match(/^\s*\[\s*\d+\]\s+(\S+)\s+\S+\s+([0-9a-f]+)\s+([0-9a-f]+)\s+([0-9a-f]+)/);
    if (m) map[m[1]] = { addr: parseInt(m[2], 16), off: parseInt(m[3], 16), size: parseInt(m[4], 16) };
  }
  return map;
};

const H238 = elfHash("GLIBC_2.38");
const H225 = elfHash("GLIBC_2.2.5");

const patch = (file) => {
  const data = readFileSync(file);
  let buf = Buffer.from(data);
  const S = sections(file);
  const vn = S[".gnu.version_r"];
  const st = S[".dynstr"];
  const ds = S[".dynsym"];
  const vs = S[".gnu.version"];
  if (!vn || !st || !ds || !vs) return { skipped: "no version sections", file };

  const blob = buf.subarray(st.off, st.off + st.size);
  const off225 = blob.indexOf(Buffer.from("GLIBC_2.2.5\0"));
  if (off225 === -1) return { skipped: "no GLIBC_2.2.5 string", file };

  const badIndexes = new Set();
  let off = 0;
  while (off < vn.size) {
    const base = vn.off + off;
    const cnt = buf.readUInt16LE(base + 2);
    const aux = buf.readUInt32LE(base + 8);
    const next = buf.readUInt32LE(base + 12);
    let a = base + aux;
    for (let i = 0; i < cnt; i += 1) {
      if (buf.readUInt32LE(a) === H238) {
        badIndexes.add(buf.readUInt16LE(a + 6));
        buf.writeUInt32LE(H225, a);
        buf.writeUInt32LE(off225, a + 8);
      }
      const n = buf.readUInt32LE(a + 12);
      if (n === 0) break;
      a += n;
    }
    if (next === 0) break;
    off += next;
  }
  if (badIndexes.size === 0) return { skipped: "already loadable", file };

  const renamed = [];
  const count = Math.floor(ds.size / 24);
  for (let i = 0; i < count; i += 1) {
    const nameOff = buf.readUInt32LE(ds.off + i * 24);
    const start = st.off + nameOff;
    const end = buf.indexOf(0, start);
    const name = buf.subarray(start, end).toString("utf8");
    const ver = buf.readUInt16LE(vs.off + i * 2);
    if (!badIndexes.has(ver)) continue;
    if (name.startsWith("__isoc23_")) {
      const short = name.slice("__isoc23_".length);
      buf = Buffer.concat([
        buf.subarray(0, start),
        Buffer.from(short.padEnd(name.length, "\0")),
        buf.subarray(start + name.length),
      ]);
      renamed.push(`${name} -> ${short}`);
    }
    buf.writeUInt16LE(1, vs.off + i * 2); // 1 == *global*: resolve by plain name
  }

  copyFileSync(file, `${file}.orig`);
  writeFileSync(file, buf);
  return { renamed, file: path.basename(file) };
};

const targets = readdirSync(pkgDir).filter((f) => f.endsWith(".node") || f.endsWith(".so"));
let touched = 0;
for (const name of targets) {
  const result = patch(path.join(pkgDir, name));
  if (result.skipped) {
    console.log(`- ${name}: ${result.skipped}`);
  } else {
    touched += 1;
    console.log(`- ${name}: rewrote ${result.renamed.length} symbol(s)`);
  }
}

if (touched === 0) {
  console.log("nothing patched; if the engine still fails, use TEST_MONGO_URI.");
} else {
  console.log("\ndone - run `npm run test:api` to exercise the database suites.");
  console.log("originals saved next to the patched files as *.orig");
}
