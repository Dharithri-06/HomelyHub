#!/usr/bin/env node
// Remove generated artefacts so the tree is back to source only.
//
// Deliberately does NOT touch:
//   - node_modules (expensive to reinstall)
//   - .env files (they hold your configuration)
//   - backend/.embedded-db (your local demo data)
// Pass --all to also drop node_modules and the embedded database.
import { existsSync, rmSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const all = process.argv.includes("--all");

const TARGETS = [
  "Frontend/dist",
  "Frontend/.qa-out",
  "Frontend/test-results",
  "Frontend/e2e-report",
  "Frontend/playwright-report",
  "backend/tests/setup/tmp-uploads",
  "backend/tests/setup/.testdb",
];

if (all) {
  TARGETS.push("node_modules", "backend/node_modules", "Frontend/node_modules", "backend/.embedded-db");
}

let removed = 0;
for (const relative of TARGETS) {
  const target = path.join(root, relative);
  if (!existsSync(target)) continue;
  rmSync(target, { recursive: true, force: true });
  console.log(`removed ${relative}`);
  removed += 1;
}

console.log(removed ? `\n${removed} artefact(s) removed.` : "Nothing to clean.");
