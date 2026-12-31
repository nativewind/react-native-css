import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import ts from "typescript";

const PACKAGE_JSON = readFileSync(
  resolve(__dirname, "../../../package.json"),
  "utf8",
);

const PACKAGE_ROOT = "/project/node_modules/react-native-css";

// A consumer's compiler checks any source file it is sent to with its own options, so the "react-native" condition (set by Expo's and React Native's tsconfigs) must lead to declarations
const { exports } = JSON.parse(PACKAGE_JSON) as {
  exports: Record<string, unknown>;
};

test.each(
  Object.keys(exports).filter(
    (subpath) => subpath !== "./package.json" && !subpath.includes("*"),
  ),
)("TypeScript resolves %s to a declaration file", (subpath) => {
  const { resolvedModule } = ts.resolveModuleName(
    `react-native-css${subpath.slice(1)}`,
    "/project/App.tsx",
    {
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      customConditions: ["react-native"],
    },
    {
      // Every file exists, so the exports map alone picks the answer
      fileExists: () => true,
      readFile: (path) =>
        path === `${PACKAGE_ROOT}/package.json` ? PACKAGE_JSON : undefined,
    },
  );

  expect(resolvedModule?.resolvedFileName).toMatch(/\.d\.ts$/);
});
