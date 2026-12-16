import { join } from "node:path";

import ts from "typescript";

import type { InlineVariable } from "../../compiler/compiler.types";
import { VAR_SYMBOL as REACTIVITY_VAR_SYMBOL } from "../../native/reactivity";
import { VAR_SYMBOL } from "../../utilities/var-symbol";

const root = join(__dirname, "../../..").replaceAll("\\", "/");

function isReactOrReactNativeFile(fileName: string): boolean {
  const normalized = fileName.replaceAll("\\", "/");
  return (
    normalized.includes("/node_modules/react-native/") ||
    normalized.includes("/node_modules/@types/react/")
  );
}

function createNodeProgram(
  rootNames: string[],
  virtualFiles: Record<string, string> = {},
): ts.Program {
  const compilerOptions: ts.CompilerOptions = {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2022,
    types: ["node"],
    skipLibCheck: false,
    noEmit: true,
    strict: true,
    paths: {
      "react-native-css/metro": [`${root}/src/metro/index.ts`],
      "react-native-css/compiler": [`${root}/src/compiler/index.ts`],
      "react-native-css/babel": [`${root}/src/babel/index.ts`],
      "react-native-css/vite": [`${root}/src/vite/index.ts`],
    },
  };

  const host = ts.createCompilerHost(compilerOptions, true);
  return ts.createProgram(rootNames, compilerOptions, {
    ...host,
    fileExists: (name) => name in virtualFiles || host.fileExists(name),
    getSourceFile: (name, languageVersion, ...rest) => {
      const content = virtualFiles[name];
      return content !== undefined
        ? ts.createSourceFile(name, content, languageVersion, true)
        : host.getSourceFile(name, languageVersion, ...rest);
    },
  });
}

test("checking a Node metro.config.ts importing react-native-css/metro does not load react-native or react", () => {
  const fixtureName = `${root}/src/__tests__/types/metro.config.fixture.ts`;
  const fixture = `
import type { MetroConfig } from "metro-config";
import {
  withReactNativeCSS,
  type WithReactNativeCSSOptions,
} from "react-native-css/metro";
import { compile, type InlineVariable } from "react-native-css/compiler";

const options: WithReactNativeCSSOptions = {
  inlineRem: 16,
  warnings: "summary",
};

export function configure(config: MetroConfig): MetroConfig {
  return withReactNativeCSS(config, options);
}

export const compiled = compile(".box { color: red; }").stylesheet();
export type CheckInlineVariable = InlineVariable;
`;

  const program = createNodeProgram([fixtureName], { [fixtureName]: fixture });
  const loadedFiles = program
    .getSourceFiles()
    .map((file) => file.fileName.replaceAll("\\", "/"));

  // Ensure the fixture actually resolved our entrypoints rather than failing silently.
  expect(loadedFiles).toContain(`${root}/src/metro/index.ts`);
  expect(loadedFiles).toContain(`${root}/src/compiler/index.ts`);

  const reactOrRnFiles = loadedFiles.filter(isReactOrReactNativeFile);
  expect(reactOrRnFiles).toStrictEqual([]);

  const allDiagnostics = ts.getPreEmitDiagnostics(program);
  const fixtureDiagnostics = allDiagnostics
    .filter((d) => d.file?.fileName.replaceAll("\\", "/") === fixtureName)
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, " "));
  expect(fixtureDiagnostics).toStrictEqual([]);

  const reactOrRnDiagnostics = allDiagnostics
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
  expect(reactOrRnDiagnostics).toStrictEqual([]);
}, 30_000);

test.each([
  ["metro", `${root}/src/metro/index.ts`],
  ["compiler", `${root}/src/compiler/index.ts`],
  ["babel", `${root}/src/babel/index.ts`],
  ["vite", `${root}/src/vite/index.ts`],
])(
  "Node-facing entrypoint %s does not transitively import react-native or react",
  (_label, entry) => {
    const program = createNodeProgram([entry]);
    const loadedFiles = program
      .getSourceFiles()
      .map((file) => file.fileName.replaceAll("\\", "/"));

    expect(loadedFiles).toContain(entry);
    expect(loadedFiles.filter(isReactOrReactNativeFile)).toStrictEqual([]);
  },
);

test("VAR_SYMBOL keeps one shared runtime and type identity across modules", () => {
  expect(REACTIVITY_VAR_SYMBOL).toBe(VAR_SYMBOL);
  expect(VAR_SYMBOL).toBe(Symbol.for("react-native-css.var"));

  const inlineVariable: InlineVariable = {
    [REACTIVITY_VAR_SYMBOL]: "inline",
    "--color": "red",
  };
  expect(inlineVariable[VAR_SYMBOL]).toBe("inline");
});
