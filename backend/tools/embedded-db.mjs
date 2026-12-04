// ------------------------------------------------------------
//  embedded-db.mjs - a real MongoDB inside the Node process
// ------------------------------------------------------------
//  Uses the optional dev dependency @0q/embedded-mongodb. The engine
//  speaks the MongoDB wire protocol but listens on a unix socket, so
//  it can only be reached from this process - not from another
//  terminal and not from a separate script.
//
//  Used by:
//    - tests/setup/db.js            (API test suite)
//    - tools/dev-embedded-server.mjs (dev server with demo data)
//
//  If the engine cannot load (see tools/enable-embedded-mongo.mjs)
//  both callers fall back gracefully; tests then skip and the dev
//  server asks for MONGO_URI instead.
// ------------------------------------------------------------

let engine = null;

export const openEmbeddedMongo = async (dir) => {
  if (engine) return engine;
  const { open } = await import("@0q/embedded-mongodb");
  engine = await open(dir);
  return engine;
};

export const closeEmbeddedMongo = async () => {
  if (!engine) return;
  await engine.close().catch(() => {});
  engine = null;
};

export const isEmbeddedOpen = () => Boolean(engine);
