const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, filename);
const { createDeferredArrayWriter } = require("../src/controllers/deferredArrayWriter.ts");
const tick = () => new Promise(resolve => setTimeout(resolve, 15));
async function main() {
  const interactions = [], written = [];
  const writer = createDeferredArrayWriter({
    write: async (key, value) => { written.push([key, value]); },
    afterInteractions: callback => interactions.push(callback),
  });
  writer.schedule("orders", ["old"], 0);
  await tick();
  // Background flush after timer but before interaction callback.
  writer.flush("orders");
  await writer.drain();
  interactions.shift()();
  assert.deepEqual(written, [["orders", ["old"]]]);
  writer.schedule("orders", ["stale"], 0);
  await tick();
  writer.schedule("orders", ["new"], 0);
  await tick();
  interactions.shift()();
  interactions.shift()();
  await writer.drain();
  assert.deepEqual(written[1], ["orders", ["new"]]);
  writer.schedule("queue", [1], 500);
  writer.schedule("queue", [1,2], 500);
  writer.schedule("orders", ["new","another"], 500);
  await writer.drain();
  assert.deepEqual(written.slice(2), [["queue",[1,2]],["orders",["new","another"]]]);
  console.log("Deferred storage: background flush, stale callbacks, latest snapshots passed.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
