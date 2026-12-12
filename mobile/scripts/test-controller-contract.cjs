const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const expected = require("./controller-contract.json");

const file = path.resolve(__dirname, "../src/controllers/useAppController.ts");
const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
const controller = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "useAppController");
assert.ok(controller?.body, "Missing root controller");
function initializer(name) {
  for (const statement of controller.body.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && declaration.name.text === name) return declaration.initializer;
    }
  }
  throw Error("Missing controller property: " + name);
}
function unwrap(node) {
  while (node && ts.isParenthesizedExpression(node)) node = node.expression;
  return node;
}
function keys(node) {
  node = unwrap(node);
  assert.ok(node && ts.isObjectLiteralExpression(node), "Expected explicit context object");
  return node.properties.map(property => {
    assert.ok(ts.isShorthandPropertyAssignment(property) || ts.isPropertyAssignment(property), "Review dynamic context fields explicitly");
    assert.ok(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name), "Expected static context key");
    return property.name.text;
  });
}
const shell = initializer("appShellContext");
assert.ok(ts.isCallExpression(shell) && ts.isArrowFunction(shell.arguments[0]), "Expected memoized shell context");
const returned = controller.body.statements.find(ts.isReturnStatement);
assert.deepEqual(keys(initializer("appScreenContext")), expected.appScreenContext);
assert.deepEqual(keys(shell.arguments[0].body), expected.appShellContext);
assert.deepEqual(keys(returned.expression), expected.controllerReturn);
console.log("Controller public context contract: " + expected.appScreenContext.length + " screen keys, " + expected.appShellContext.length + " shell keys, " + expected.controllerReturn.length + " return keys preserved.");
