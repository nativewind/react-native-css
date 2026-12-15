import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const root = path.resolve(import.meta.dirname, "../..");
/** @type {{ exports: Record<string, unknown> }} */
const pkg = JSON.parse(
  fs.readFileSync(path.join(root, "package.json"), "utf8"),
);

/**
 * Collect every leaf target string from a package.json exports value.
 *
 * @param {unknown} node
 * @param {string} trail
 * @returns {Array<{ trail: string; target: string }>}
 */
function collectTargets(node, trail) {
  if (typeof node === "string") {
    return [{ trail, target: node }];
  }
  if (node && typeof node === "object" && !Array.isArray(node)) {
    /** @type {Array<{ trail: string; target: string }>} */
    const results = [];
    for (const [key, value] of Object.entries(node)) {
      results.push(...collectTargets(value, `${trail}.${key}`));
    }
    return results;
  }
  return [];
}

/**
 * Enumerate every wildcard component name handled by "./components/*".
 *
 * @returns {string[]}
 */
function getWildcardComponentNames() {
  const exactSubpaths = new Set(
    Object.keys(pkg.exports)
      .filter((key) => key.startsWith("./components/") && !key.includes("*"))
      .map((key) => key.slice("./components/".length)),
  );

  const entries = fs.readdirSync(path.join(root, "src/components"), {
    withFileTypes: true,
  });

  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".tsx"))
    .map((entry) => entry.name.slice(0, -".tsx".length))
    .filter(
      (name) =>
        !name.endsWith(".native") &&
        !name.endsWith(".web") &&
        !exactSubpaths.has(name),
    )
    .sort();
}

void test("every package.json exports target exists on disk after build", () => {
  const wildcardComponents = getWildcardComponentNames();
  assert(
    wildcardComponents.includes("View"),
    "Expected View in src/components wildcard entries",
  );
  assert(
    wildcardComponents.includes("SafeAreaProvider"),
    "Expected SafeAreaProvider in src/components wildcard entries",
  );

  /** @type {string[]} */
  const missing = [];

  for (const [subpath, entry] of Object.entries(pkg.exports)) {
    const targets = collectTargets(entry, subpath);
    assert(targets.length > 0, `No export targets found for ${subpath}`);

    for (const { trail, target } of targets) {
      if (target.includes("*")) {
        assert.equal(
          subpath,
          "./components/*",
          `Unexpected wildcard export subpath: ${subpath}`,
        );
        for (const name of wildcardComponents) {
          const expanded = target.replaceAll("*", name);
          const fullPath = path.resolve(root, expanded);
          if (!fs.existsSync(fullPath)) {
            missing.push(`${trail} (${name}) -> ${expanded}`);
          }
        }
      } else {
        const fullPath = path.resolve(root, target);
        if (!fs.existsSync(fullPath)) {
          missing.push(`${trail} -> ${target}`);
        }
      }
    }
  }

  assert.deepEqual(
    missing,
    [],
    `Missing export targets:\n${missing.join("\n")}`,
  );
});

void test("dist/module/components/index.cjs relative requires align with ./components/* react-native targets", () => {
  const indexSource = fs.readFileSync(
    path.join(root, "dist/module/components/index.cjs"),
    "utf8",
  );
  const relativeRequires = [
    ...indexSource.matchAll(/require\("\.\/([^"]+)"\)/g),
  ].map((match) => String(match[1]));

  assert(
    relativeRequires.length >= 16,
    `Expected at least 16 component requires in index.cjs, got ${relativeRequires.length}`,
  );

  /** @type {Record<string, Record<string, string>>} */
  const wildcardExport = /** @type {Record<string, Record<string, string>>} */ (
    pkg.exports["./components/*"]
  );
  const rnTarget = wildcardExport["react-native"]?.default;
  const browserTarget = wildcardExport.browser?.default;

  assert.equal(rnTarget, "./dist/module/components/*.js");
  assert.equal(browserTarget, "./dist/module/components/*.js");

  for (const name of relativeRequires) {
    const barrelTarget = path.resolve(
      root,
      "dist/module/components",
      `${name}.js`,
    );
    const subpathTarget = path.resolve(root, rnTarget.replaceAll("*", name));
    assert.equal(subpathTarget, barrelTarget);
    assert(
      fs.existsSync(barrelTarget),
      `Missing dist/module wrapper for ${name}: ${barrelTarget}`,
    );
  }
});

void test("react-native-safe-area-context exports native wrapper for react-native and web re-export for browser/import/require", () => {
  /** @type {Record<string, Record<string, string>>} */
  const safeAreaExport = /** @type {Record<string, Record<string, string>>} */ (
    pkg.exports["./components/react-native-safe-area-context"]
  );

  const rnDefault = safeAreaExport["react-native"]?.default;
  const browserDefault = safeAreaExport.browser?.default;
  const importDefault = safeAreaExport.import?.default;
  const requireDefault = safeAreaExport.require?.default;

  assert.equal(
    rnDefault,
    "./dist/module/components/react-native-safe-area-context.native.js",
  );
  assert.equal(
    browserDefault,
    "./dist/module/components/react-native-safe-area-context.js",
  );
  assert.equal(
    importDefault,
    "./dist/module/components/react-native-safe-area-context.js",
  );
  assert.equal(
    requireDefault,
    "./dist/commonjs/components/react-native-safe-area-context.js",
  );

  const nativeCode = fs.readFileSync(path.resolve(root, rnDefault), "utf8");
  const webCode = fs.readFileSync(path.resolve(root, browserDefault), "utf8");

  assert(
    nativeCode.includes("VariableContextProvider"),
    "Expected native safe-area wrapper to include VariableContextProvider",
  );
  assert(
    !webCode.includes("VariableContextProvider") &&
      !webCode.includes("native-internal"),
    "Expected web safe-area module not to import native-internal runtime",
  );
});
