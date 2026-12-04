// ------------------------------------------------------------
//  Mounted-rendering smoke test (QA harness, not shipped)
// ------------------------------------------------------------
//  Renders the real components through esbuild + jsdom against the
//  live API. Catches runtime errors that a successful build does
//  not: undefined reads, bad hook order, crashes in render paths.
//
//  Usage: node qa/render.mjs [apiBase]
// ------------------------------------------------------------

import { JSDOM } from "jsdom";
import { build } from "esbuild";
import path from "node:path";
import fs from "node:fs/promises";

const apiBase = process.argv[2] || "http://localhost:8080/api";

const dom = new JSDOM(
  `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div></body></html>`,
  { url: "http://localhost:5173/", pretendToBeVisual: true },
);

// Minimal browser surface the components expect.
global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, "navigator", { value: dom.window.navigator, configurable: true });
global.HTMLElement = dom.window.HTMLElement;
global.Element = dom.window.Element;
global.Node = dom.window.Node;
global.getComputedStyle = dom.window.getComputedStyle;
global.requestAnimationFrame = (cb) => setTimeout(cb, 0);
global.cancelAnimationFrame = (id) => clearTimeout(id);
global.localStorage = dom.window.localStorage;
global.sessionStorage = dom.window.sessionStorage;
global.ShadowRoot = dom.window.ShadowRoot;
global.SVGElement = dom.window.SVGElement;
global.HTMLDivElement = dom.window.HTMLDivElement;
global.HTMLInputElement = dom.window.HTMLInputElement;
global.HTMLFormElement = dom.window.HTMLFormElement;
global.Event = dom.window.Event;
global.CustomEvent = dom.window.CustomEvent;
global.KeyboardEvent = dom.window.KeyboardEvent;
global.MouseEvent = dom.window.MouseEvent;
global.DragEvent = dom.window.DragEvent || dom.window.MouseEvent;
global.DOMParser = dom.window.DOMParser;
// axios picks the XHR adapter inside jsdom, so route XHR through our
// fetch shim: that is the only way the auth cookie reaches the API.
class FetchBackedXHR {
  constructor() {
    this.readyState = 0;
    this.status = 0;
    this.statusText = "";
    this.responseText = "";
    this.response = "";
    this.responseType = "";
    this.withCredentials = false;
    this.timeout = 0;
    this._headers = {};
    this._resHeaders = {};
    this.onreadystatechange = null;
    this.onload = null;
    this.onerror = null;
    this.ontimeout = null;
    this.onabort = null;
  }

  open(method, url) {
    this._method = method;
    this._url = url;
    this.readyState = 1;
  }

  setRequestHeader(name, value) {
    this._headers[name.toLowerCase()] = value;
  }

  getAllResponseHeaders() {
    return Object.entries(this._resHeaders)
      .map(([k, v]) => `${k}: ${v}`)
      .join("\r\n");
  }

  getResponseHeader(name) {
    return this._resHeaders[String(name).toLowerCase()] ?? null;
  }

  abort() {
    this._aborted = true;
  }

  async send(body) {
    const method = String(this._method || "GET").toUpperCase();
    try {
      const options = { method, headers: { ...this._headers } };
      if (body !== undefined && method !== "GET" && method !== "HEAD") options.body = body;
      const response = await global.fetch(this._url, options);
      this.status = response.status;
      this.statusText = response.statusText;
      response.headers.forEach((value, key) => {
        this._resHeaders[key.toLowerCase()] = value;
      });
      this.responseText = await response.text();
      this.response = this.responseText;
      this.readyState = 4;
      if (this.onreadystatechange) this.onreadystatechange();
      if (this.onload) this.onload();
    } catch (error) {
      this.readyState = 4;
      this.status = 0;
      if (this.onerror) this.onerror(error);
    }
  }
}
global.XMLHttpRequest = FetchBackedXHR;
dom.window.XMLHttpRequest = FetchBackedXHR;
global.customElements = dom.window.customElements;
global.MutationObserver = dom.window.MutationObserver;
global.IntersectionObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
global.matchMedia =
  dom.window.matchMedia ||
  (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
const nativeFetch = global.fetch.bind(global);
// The app calls "/api/v1/..." (Vite proxy in real life). In jsdom there is
// no proxy, so rewrite those to the API base. Anything absolute passes through.
global.fetch = (url, opts = {}) => {
  // axios may pass a Request object; normalise before rewriting
  const raw = typeof url === "string" ? url : url?.url || String(url);
  // jsdom has no cookie jar for fetch; the auth pass sets __QA_COOKIE__
  const merged = { ...opts };
  if (global.__QA_COOKIE__) {
    const headers = new Headers(opts.headers || {});
    if (!headers.has("cookie")) headers.set("cookie", global.__QA_COOKIE__);
    merged.headers = headers;
  }
  opts = merged;
  const target = raw.startsWith("http")
    ? raw
    : `${apiBase.replace(/\/api$/, "")}${raw.startsWith("/") ? raw : `/${raw}`}`;
  return nativeFetch(target, opts);
};
dom.window.matchMedia = global.matchMedia;
dom.window.scrollTo = () => {};

const errors = [];
dom.window.addEventListener("error", (event) => errors.push(String(event.message)));
const origError = console.error;
console.error = (...args) => {
  const text = args.map((a) => (a && a.message ? a.message : String(a))).join(" ");
  errors.push(text);
  // keep the terminal readable: the report carries the detail
  if (process.env.QA_VERBOSE) origError(text.slice(0, 200));
};

// Bundle the real source. `import.meta.env` is what Vite injects.
await fs.mkdir(".qa-out", { recursive: true });
await build({
  entryPoints: [process.env.QA_ENTRY || "qa/entry.jsx"],
  bundle: true,
  outfile: ".qa-out/bundle.mjs",
  format: "esm",
  platform: "browser",
  target: "es2020",
  loader: { ".js": "jsx", ".jsx": "jsx" },
  jsx: "automatic",
  define: {
    "process.env.NODE_ENV": '"development"',
    "import.meta.env.VITE_API_BASE_URL": JSON.stringify(apiBase),
    "import.meta.env.MODE": '"development"',
    "import.meta.env.DEV": "true",
    "import.meta.env.PROD": "false",
  },
  plugins: [
    {
      name: "stub-styles-and-assets",
      setup(b) {
        b.onResolve({ filter: /\.(css|png|jpe?g|webp|svg|gif)$/ }, (args) => ({
          path: args.path,
          namespace: "stub",
        }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          contents: "export default {};",
          loader: "js",
        }));
      },
    },
  ],
  logLevel: "error",
});

const bundle = await fs.readFile(".qa-out/bundle.mjs", "utf8");
// Write to a real module file: a data: URL cannot be introspected and
// makes stack traces unreadable when something throws.
await fs.writeFile(".qa-out/bundle-final.mjs", bundle);
await import(new URL("../.qa-out/bundle-final.mjs", import.meta.url).href);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Wait for the in-page controller, with a hard cap.
const deadline = Date.now() + 90000;
while (!global.__QA_DONE__ && Date.now() < deadline) {
  await wait(200);
  if (global.__QA_STALL__) break;
}
const report = global.__QA_REPORT__ || global.__QA_AUTH_REPORT__;
console.log("STAGE:", global.__QA_STAGE__, "FETCHERR:", global.__QA_FETCH_ERROR__);
console.log("DEBUG:", JSON.stringify(global.__QA_DEBUG__));
console.log("QA_JSON_START");
console.log(JSON.stringify({ report: report || [], errors }, null, 2));
console.log("QA_JSON_END");
process.exit(0);
