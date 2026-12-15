import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
/** @type {typeof import("typescript")} */
const ts = require("typescript");

const root = path
  .resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
  .replaceAll("\\", "/");

/** @param {string} fileName */
function isReactOrReactNativeFile(fileName) {
  const normalized = fileName.replaceAll("\\", "/");
  return (
    normalized.includes("/node_modules/react-native/") ||
    normalized.includes("/node_modules/@types/react/")
  );
}

/**
 * @param {string} entry
 * @param {import("typescript").CompilerOptions} options
 */
function inspectBuiltEntrypoint(entry, options) {
  const program = ts.createProgram([entry], options);
  const loadedFiles = program
    .getSourceFiles()
    .map((file) => file.fileName.replaceAll("\\", "/"));
  assert(loadedFiles.includes(entry), `expected program to load ${entry}`);
  const reactOrRnFiles = loadedFiles.filter(isReactOrReactNativeFile);
  assert.deepEqual(reactOrRnFiles, []);

  const reactOrRnDiagnostics = ts
    .getPreEmitDiagnostics(program)
    .filter((d) => {
      if (d.file && isReactOrReactNativeFile(d.file.fileName)) {
        return true;
      }
      return (
        d.code === 2403 &&
        ts
          .flattenDiagnosticMessageText(d.messageText, " ")
          .includes("Variable 'require'")
      );
    })
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, " "));
  assert.deepEqual(reactOrRnDiagnostics, []);
}

/** @type {import("typescript").CompilerOptions} */
const nodeNextOptions = {
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  target: ts.ScriptTarget.ES2022,
  types: ["node"],
  skipLibCheck: false,
  noEmit: true,
  strict: true,
};

for (const format of ["module", "commonjs"]) {
  for (const entrypoint of ["metro", "compiler", "babel", "vite"]) {
    const dtsPath = `${root}/dist/typescript/${format}/src/${entrypoint}/index.d.ts`;
    await test(`built ${format} ${entrypoint} declarations do not pull in react-native or react`, () => {
      inspectBuiltEntrypoint(dtsPath, nodeNextOptions);
    });
  }
}

await test("Node metro.config.ts resolving package exports does not pull in react-native or react", () => {
  const fixtureName = `${root}/node/__tests__/_metro-config-fixture.mts`;
  const fixture = `
import type { MetroConfig } from "metro-config";
import { withReactNativeCSS } from "react-native-css/metro";
import { compile } from "react-native-css/compiler";

export function configure(config: MetroConfig): MetroConfig {
  return withReactNativeCSS(config, { inlineRem: 16 });
}

export const sheet = compile(".a { color: red; }").stylesheet();
`;

  const host = ts.createCompilerHost(nodeNextOptions, true);
  const program = ts.createProgram([fixtureName], nodeNextOptions, {
    ...host,
    fileExists: (name) => name === fixtureName || host.fileExists(name),
    getSourceFile: (name, languageVersion, ...rest) =>
      name === fixtureName
        ? ts.createSourceFile(name, fixture, languageVersion, true)
        : host.getSourceFile(name, languageVersion, ...rest),
  });

  const loadedFiles = program
    .getSourceFiles()
    .map((file) => file.fileName.replaceAll("\\", "/"));

  assert(
    loadedFiles.includes(`${root}/dist/typescript/module/src/metro/index.d.ts`),
    "expected package self-reference to resolve built metro declarations",
  );
  assert(
    loadedFiles.includes(
      `${root}/dist/typescript/module/src/compiler/index.d.ts`,
    ),
    "expected package self-reference to resolve built compiler declarations",
  );
  assert.deepEqual(loadedFiles.filter(isReactOrReactNativeFile), []);

  const fixtureDiagnostics = ts
    .getPreEmitDiagnostics(program, program.getSourceFile(fixtureName))
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, " "));
  assert.deepEqual(fixtureDiagnostics, []);
});

await test("VAR_SYMBOL keeps shared runtime identity across built ESM and CommonJS outputs", async () => {
  /** @type {{ VAR_SYMBOL: symbol }} */
  const esm = await import("../../dist/module/utilities/var-symbol.js");
  /** @type {{ VAR_SYMBOL: symbol }} */
  const cjs = require("../../dist/commonjs/utilities/var-symbol.js");
  assert.equal(esm.VAR_SYMBOL, cjs.VAR_SYMBOL);
  assert.equal(esm.VAR_SYMBOL, Symbol.for("react-native-css.var"));
});
