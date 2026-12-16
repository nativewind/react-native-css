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
