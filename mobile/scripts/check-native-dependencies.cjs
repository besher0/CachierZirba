const assert = require("node:assert/strict");
const manifest = require("../package.json");
const lock = require("../package-lock.json");
const reactNative = Object.entries(lock.packages).filter(([name]) =>
  name === "node_modules/react-native" || name.endsWith("/node_modules/react-native"));
assert.equal(reactNative.length, 1, "Duplicate React Native package instances");
assert.equal(reactNative[0][1].version, manifest.dependencies["react-native"]);
const react = Object.entries(lock.packages).filter(([name]) =>
  name === "node_modules/react" || name.endsWith("/node_modules/react"));
for (const [, entry] of react) assert.equal(entry.version, manifest.dependencies.react);
console.log("Native dependency graph: one React Native version, matching React peers.");
