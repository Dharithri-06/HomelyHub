// ------------------------------------------------------------
//  isMain.js - "was this file the one node was started with?"
// ------------------------------------------------------------
//  Scripts (npm run seed, npm run create-admin) must run their
//  top-level code only when executed directly, not when a test
//  imports them.
//
//  Building the comparison string by hand (a file:// URL glued
//  together from process.argv[1]) breaks on Windows - argv[1] is
//  `E:\path\script.js`, with backslashes and a drive letter - and
//  on any path containing spaces, because the hand-built URL is not
//  percent-encoded while import.meta.url is. pathToFileURL()
//  performs the correct conversion for the current platform in
//  both cases.

import { pathToFileURL } from "node:url";

export const isMainModule = (importMetaUrl, argv1 = process.argv[1]) =>
  Boolean(argv1) && importMetaUrl === pathToFileURL(argv1).href;

export default isMainModule;
