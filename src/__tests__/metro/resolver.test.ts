import { resolve } from "node:path";

import type { MetroConfig } from "metro-config";
import type {
  CustomResolutionContext,
  CustomResolver,
  Resolution,
} from "metro-resolver";
import { getBundleModeMetroConfig } from "react-native-worklets/bundleMode";

import { withReactNativeCSS } from "../../metro";

// The shipped typings take no argument, but the function wraps the config it is given
const withBundleMode = getBundleModeMetroConfig as (
  config: MetroConfig,
) => MetroConfig;

const APP = "/project/App.tsx";
const REACT_NATIVE = "/project/node_modules/react-native/index.js";
const SHIM = require.resolve(
  "react-native-worklets/bundleMode/shims/reactNativeShim.js",
);
// Where src/metro/resolver.ts expects its own files to be
const COMPONENTS = resolve(
  __dirname,
  "../../../../dist/commonjs/components/index.cjs",
);

// Metro's default resolver, for the only two requests these tests make
const metroResolver: CustomResolver = (_context, moduleName) => {
  const filePath = {
    "react-native": REACT_NATIVE,
    "react-native-css/components": COMPONENTS,
  }[moduleName];
  if (!filePath) throw new Error(`Unexpected request: ${moduleName}`);
  return { type: "sourceFile", filePath };
};

function withPolyfill(config: MetroConfig) {
  return withReactNativeCSS(config, {
    globalClassNamePolyfill: true,
    disableTypeScriptGeneration: true,
  });
}

// Follows the `react-native` import from App.tsx, then each resolved file's own, until it reaches the real package
function reactNativeImports(config: MetroConfig) {
  const resolveRequest = config.resolver?.resolveRequest;
  if (!resolveRequest) throw new Error("No resolveRequest");

  const files = [APP];
  while (files.at(-1) !== REACT_NATIVE) {
    const context = {
      originModulePath: files.at(-1),
      resolveRequest: metroResolver,
    } as CustomResolutionContext;
    const resolution: Resolution = resolveRequest(
      context,
      "react-native",
      "ios",
    );
    if (resolution.type !== "sourceFile") throw new Error(resolution.type);

    files.push(resolution.filePath);
    if (files.indexOf(resolution.filePath) < files.length - 1) {
      throw new Error(`Import cycle: ${files.join(" -> ")}`);
    }
  }
  return files;
}

const emptyConfig = (): MetroConfig => ({
  resolver: {},
  serializer: {},
  transformer: {},
});

describe("react-native-worklets bundle mode", () => {
  test("wrapped by react-native-css", () => {
    expect(
      reactNativeImports(withPolyfill(withBundleMode(emptyConfig()))),
    ).toStrictEqual([APP, COMPONENTS, SHIM, REACT_NATIVE]);
  });

  test("wrapping react-native-css", () => {
    expect(
      reactNativeImports(withBundleMode(withPolyfill(emptyConfig()))),
    ).toStrictEqual([APP, SHIM, REACT_NATIVE]);
  });
});
