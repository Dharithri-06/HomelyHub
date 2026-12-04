#!/usr/bin/env node
// ------------------------------------------------------------
//  OPTIONAL local MongoDB substitute for development
// ------------------------------------------------------------
//  Some sandboxes (and locked-down CI images) cannot install a
//  MongoDB server. This script exposes a small HTTP API that the
//  backend's `stdio-mongo` driver can read and write:
//
//      GET    /<database>/<collection>        list documents
//      POST   /<database>/<collection>/find   query documents
//      POST   /<database>/<collection>        insert one / many
//      PATCH  /<database>/<collection>        update many
//      DELETE /<database>/<collection>        delete many
//      POST   /<database>/<collection>/count  count documents
//
//  It is clearly a development helper, not a MongoDB server: it
//  is not installed by default, the app only speaks to it when
//  MONGO_DRIVER=stdio is set explicitly, and data is lost when
//  the process exits.
//
//  Run with:  node tools/embedded-mongo/server.js
// ------------------------------------------------------------

import http from "node:http";
import { MongoPortable } from "mongo-portable";

const PORT = Number(process.env.EMBEDDED_MONGO_PORT || 27099);

const databases = new Map();
const getDb = (name) => {
  if (!databases.has(name)) databases.set(name, new MongoPortable(name));
  return databases.get(name);
};

// deep-equality helpers for the small query language we support
const matches = (doc, query = {}) =>
  Object.entries(query || {}).every(([key, value]) => {
    if (key === "$and") return value.every((sub) => matches(doc, sub));
    if (key === "$or") return value.some((sub) => matches(doc, sub));
    const actual = readPath(doc, key);
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return Object.entries(value).every(([operator, operand]) => {
        if (operator === "$gte") return compare(actual, operand) >= 0;
        if (operator === "$gt") return compare(actual, operand) > 0;
        if (operator === "$lte") return compare(actual, operand) <= 0;
        if (operator === "$lt") return compare(actual, operand) < 0;
        if (operator === "$ne") return !same(actual, operand);
        if (operator === "$in") return Array.isArray(operand) && operand.some((item) => same(actual, item));
        if (operator === "$nin") return Array.isArray(operand) && !operand.some((item) => same(actual, item));
        if (operator === "$exists") return operand ? actual !== undefined : actual === undefined;
        if (operator === "$not") {
          if (operand?.$elemMatch) {
            const list = Array.isArray(actual) ? actual : [];
            return !list.some((item) => matches(item, operand.$elemMatch));
          }
          return !matches({ value: actual }, { value: operand });
        }
        if (operator === "$elemMatch") {
          const list = Array.isArray(actual) ? actual : [];
          return list.some((item) =>
            item && typeof item === "object" ? matches(item, operand) : matches({ value: item }, { value: operand }),
          );
        }
        return false;
      });
    }
    if (Array.isArray(actual) && !Array.isArray(value)) return actual.some((item) => same(item, value));
    return same(actual, value);
  });

const readPath = (doc, path) => {
  if (!path) return undefined;
  if (path.includes(".")) {
    return path.split(".").reduce((acc, part) => (acc == null ? undefined : acc[part]), doc);
  }
  return doc?.[path];
};

const toTime = (value) => {
  if (value === null || value === undefined) return NaN;
  const date = value instanceof Date ? value : new Date(value);
  const time = date.getTime();
  return Number.isNaN(time) ? NaN : time;
};

const compare = (a, b) => {
  const ta = toTime(a);
  const tb = toTime(b);
  if (!Number.isNaN(ta) && !Number.isNaN(tb) && a instanceof Date) return ta - tb;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "string" && typeof b === "string") return a < b ? -1 : a > b ? 1 : 0;
  if (a === undefined) return -1;
  if (b === undefined) return 1;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
};

const same = (a, b) => {
  if (a === b) return true;
  if (a === null || b === null || a === undefined || b === undefined) return false;
  const ta = toTime(a);
  const tb = toTime(b);
  if (a instanceof Date || b instanceof Date) {
    if (!Number.isNaN(ta) && !Number.isNaN(tb)) return ta === tb;
    return false;
  }
  if (typeof a === "object" || typeof b === "object") {
    try {
      return JSON.stringify(a) === JSON.stringify(b);
    } catch {
      return false;
    }
  }
  return false;
};

const readBody = (req) =>
  new Promise((resolve) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      if (!raw) return resolve({});
      try {
        return resolve(JSON.parse(raw));
      } catch {
        return resolve({});
      }
    });
  });

const send = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const parts = url.pathname.split("/").filter(Boolean);

  if (url.pathname === "/health") {
    return send(res, 200, { ok: true, engine: "mongo-portable (development helper)" });
  }
  if (parts.length < 2) return send(res, 400, { error: "Use /<database>/<collection>" });

  const [database, collectionName] = parts;
  const action = parts[2];
  const db = getDb(database);
  const collection = await db.collection(collectionName);

  try {
    if (req.method === "GET" && parts.length === 2) {
      const documents = await collection.find({});
      return send(res, 200, { documents: documents || [] });
    }

    if (req.method === "POST" && action === "find") {
      const body = await readBody(req);
      const documents = await collection.find(body.query || {});
      return send(res, 200, { documents: documents || [] });
    }

    if (req.method === "POST" && action === "findOne") {
      const body = await readBody(req);
      const documents = (await collection.find(body.query || {})) || [];
      return send(res, 200, { document: documents[0] || null });
    }

    if (req.method === "POST" && action === "count") {
      const body = await readBody(req);
      const documents = (await collection.find(body.query || {})) || [];
      return send(res, 200, { count: documents.length });
    }

    if (req.method === "POST" && parts.length === 2) {
      const body = await readBody(req);
      if (Array.isArray(body.documents)) {
        const inserted = [];
        for (const document of body.documents) {
          inserted.push(await collection.insert(document));
        }
        return send(res, 201, { documents: inserted });
      }
      const inserted = await collection.insert(body.document || {});
      return send(res, 201, { document: inserted });
    }

    if (req.method === "PATCH") {
      const body = await readBody(req);
      const documents = (await collection.find(body.query || {})) || [];
      const updated = [];
      for (const document of documents) {
        const patched = applyUpdate(document, body.update || {});
        await collection.deleteOne({ _id: document._id });
        updated.push(await collection.insert(patched));
      }
      return send(res, 200, { documents: updated });
    }

    if (req.method === "DELETE") {
      let body = {};
      if (parts.length === 2) {
        body = await readBody(req);
      } else if (action === "deleteOne") {
        body = await readBody(req);
      }
      const documents = (await collection.find(body.query || {})) || [];
      const keep = documents.length;
      await collection.deleteMany?.(body.query || {});
      if (typeof collection.deleteMany !== "function") {
        for (const document of documents) await collection.deleteOne({ _id: document._id });
      }
      return send(res, 200, { deletedCount: keep });
    }

    return send(res, 404, { error: "Unsupported operation" });
  } catch (error) {
    return send(res, 500, { error: error.message });
  }
});

const applyUpdate = (document, update) => {
  const next = { ...document };
  if (update.$set) {
    for (const [key, value] of Object.entries(update.$set)) setPath(next, key, value);
  }
  if (update.$inc) {
    for (const [key, value] of Object.entries(update.$inc)) {
      setPath(next, key, (readPath(next, key) || 0) + value);
    }
  }
  if (update.$unset) {
    for (const key of Object.keys(update.$unset)) setPath(next, key, undefined);
  }
  const literalKeys = Object.keys(update).filter((key) => !key.startsWith("$"));
  for (const key of literalKeys) setPath(next, key, update[key]);
  return next;
};

const setPath = (target, path, value) => {
  const parts = path.split(".");
  let node = target;
  for (let index = 0; index < parts.length - 1; index += 1) {
    if (typeof node[parts[index]] !== "object" || node[parts[index]] === null) {
      node[parts[index]] = {};
    }
    node = node[parts[index]];
  }
  if (value === undefined) delete node[parts[parts.length - 1]];
  else node[parts[parts.length - 1]] = value;
};

server.listen(PORT, "0.0.0.0", () => {
  // eslint-disable-next-line no-console
  console.log(`dev mongo helper listening on ${PORT}`);
});
