const fs = require("node:fs");
const path = require("node:path");

// Architecture budgets: a deliberate change can adjust these after review.
// Do not minify or pack unrelated responsibilities into single lines.
const directory = path.resolve(__dirname, "../src/controllers");
const mainFile = "useAppController.ts";
const mainLimit = 1250;
const domainLimit = 1000;
const hooks = fs.readdirSync(directory).filter(name => /^use[A-Z][A-Za-z]+\.ts$/.test(name));
if (!hooks.includes(mainFile)) throw new Error("Missing root controller");
let failed = false;
for (const name of hooks) {
  const count = fs.readFileSync(path.join(directory, name), "utf8").split(/\r?\n/).length;
  const limit = name === mainFile ? mainLimit : domainLimit;
  if (count > limit) {
    console.error(name + ": " + count + " lines exceeds " + limit + "; extract a cohesive domain first.");
    failed = true;
  }
  if (name === mainFile) console.log(name + ": " + count + " / " + limit + " lines");
}
if (failed) process.exitCode = 1;
else console.log("Controller size budgets passed (" + hooks.length + " hooks checked).");
