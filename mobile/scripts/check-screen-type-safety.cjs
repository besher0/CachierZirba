const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const directory = path.resolve(__dirname, "../src/screens");
const files = fs.readdirSync(directory).filter(name => name.endsWith(".tsx"));
const violations = [];
for (const name of files) {
  const source = fs.readFileSync(path.join(directory, name), "utf8");
  if (/@ts-nocheck|@ts-ignore/.test(source)) violations.push(name + ": suppressed TypeScript diagnostics");
  const parsed = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  function visit(node) {
    if (node.kind === ts.SyntaxKind.AnyKeyword) {
      const line = parsed.getLineAndCharacterOfPosition(node.getStart(parsed)).line + 1;
      violations.push(name + ":" + line + ": explicit any");
    }
    ts.forEachChild(node, visit);
  }
  visit(parsed);
}
if (violations.length) {
  console.error(violations.join("\n"));
  process.exitCode = 1;
} else {
  console.log("Screen type-safety guard passed (" + files.length + " files).");
}
