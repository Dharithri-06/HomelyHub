#!/usr/bin/env node
// Refuse to ship if a real-looking credential is tracked by git.
//
// This is a guard rail, not a replacement for review. It looks for the
// shapes of live keys from the providers this project can use. It never
// prints the matching value, only the file and line, so the secret is
// not copied into a terminal log or CI transcript.
import { execFileSync } from "node:child_process";

const PATTERNS = [
  { name: "Groq / OpenAI style key", re: /\bsk-[A-Za-z0-9_-]{20,}/ },
  { name: "Razorpay live key", re: /\brzp_live_[A-Za-z0-9]{10,}/ },
  { name: "Razorpay test key", re: /\brzp_test_[A-Za-z0-9]{10,}/ },
  { name: "Google API key", re: /\bAIza[0-9A-Za-z_-]{30,}/ },
  {
    name: "MongoDB Atlas connection string",
    // Any SRV URI with credentials is reported. Documentation that needs
    // to show the shape writes it without a password, or the line is
    // exempted by the placeholder check below.
    re: /mongodb\+srv:\/\/[^\s"'/]+:[^\s"'@]+@/i,
  },
  { name: "Private key block", re: /-----BEGIN (RSA |OPENSSH |EC )?PRIVATE KEY-----/ },
  { name: "AWS access key id", re: /\bAKIA[0-9A-Z]{16}\b/ },
];

// .env.example is meant to be read and holds placeholders only.
const ALLOWED_FILES = new Set([".env.example", "backend/.env.example", "Frontend/.env.example"]);

const listFiles = () =>
  execFileSync("git", ["ls-files"], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean)
    .filter((file) => !file.endsWith("package-lock.json") && !file.endsWith(".lock"));

// Files git tracks but should never contain secrets we scan text in.
const BINARY_EXT = /\.(png|jpe?g|webp|gif|ico|woff2?|ttf|eot|zip|pdf|mp4)$/i;

let findings = 0;

for (const file of listFiles()) {
  if (BINARY_EXT.test(file)) continue;
  let content;
  try {
    content = execFileSync("git", ["show", `:${file}`], { encoding: "utf8" });
  } catch {
    continue; // deleted or unreadable
  }

  const lines = content.split("\n");
  for (const { name, re } of PATTERNS) {
    for (const [index, line] of lines.entries()) {
      if (!re.test(line)) continue;
      // Placeholders in example files are expected and safe.
      if (ALLOWED_FILES.has(file) || /replace-me|placeholder|your-|<.*>|xxx/i.test(line)) {
        continue;
      }
      findings += 1;
      // Never print the value: only where it is.
      console.error(`  ${file}:${index + 1}  looks like a ${name}`);
    }
  }
}

if (findings > 0) {
  console.error(
    `\nFound ${findings} possible credential(s) in tracked files.\n` +
      "Remove them from the code, rotate the credential, and add the file to .gitignore.\n" +
      "Git history still contains them: rotating the key is what actually protects you.",
  );
  process.exit(1);
}

console.log("No credentials found in tracked files.");
