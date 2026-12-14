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

describe("react-native-svg resolution", () => {
  const SVG = "/project/node_modules/react-native-svg/src/index.ts";
  const SVG_CSS = "/project/node_modules/react-native-svg/css/index.js";
  const SAFE_AREA =
    "/project/node_modules/react-native-safe-area-context/src/index.tsx";
  const RNW_VIEW =
    "/project/node_modules/react-native-web/dist/exports/View/index.js";
  // Where src/metro/resolver.ts expects its own files to be
  const SVG_SHIM = resolve(
    __dirname,
    "../../../../src/components/react-native-svg.tsx",
  );
  const SVG_SHIM_DIST = resolve(
    __dirname,
    "../../../../dist/module/components/react-native-svg.js",
  );
  const SAFE_AREA_SHIM = resolve(
    __dirname,
    "../../../../src/components/react-native-safe-area-context.native.tsx",
  );
  const VIEW_SHIM = resolve(__dirname, "../../../../src/components/View.tsx");

  const svgMetroResolver: CustomResolver = (_context, moduleName) => {
    const filePath = {
      "react-native": REACT_NATIVE,
      "react-native-css/components": COMPONENTS,
      "react-native-css/components/View": VIEW_SHIM,
      "react-native-safe-area-context": SAFE_AREA,
      "react-native-css/components/react-native-safe-area-context":
        SAFE_AREA_SHIM,
      "react-native-web/dist/exports/View": RNW_VIEW,
      "react-native-svg": SVG,
      "react-native-svg/css": SVG_CSS,
      "react-native-css/components/react-native-svg": SVG_SHIM,
    }[moduleName];
    if (!filePath) throw new Error(`Unexpected request: ${moduleName}`);
    return { type: "sourceFile", filePath };
  };

  function resolveModule(
    config: MetroConfig,
    originModulePath: string,
    moduleName: string,
    platform: string,
  ) {
    const resolveRequest = config.resolver?.resolveRequest;
    if (!resolveRequest) throw new Error("No resolveRequest");
    const resolution = resolveRequest(
      {
        originModulePath,
        resolveRequest: svgMetroResolver,
      } as CustomResolutionContext,
      moduleName,
      platform,
    );
    if (resolution.type !== "sourceFile") throw new Error(resolution.type);
    return resolution.filePath;
  }

  test.each(["ios", "android", "web"])(
    "redirects app imports on %s and avoids a cycle from the shim",
    (platform) => {
      const config = withPolyfill(emptyConfig());

      expect(resolveModule(config, APP, "react-native-svg", platform)).toBe(
        SVG_SHIM,
      );
      expect(
        resolveModule(config, SVG_SHIM, "react-native-svg", platform),
      ).toBe(SVG);
      expect(
        resolveModule(config, SVG_SHIM_DIST, "react-native-svg", platform),
      ).toBe(SVG);
      expect(resolveModule(config, APP, "react-native-svg/css", platform)).toBe(
        SVG_CSS,
      );
    },
  );

  test("does not intercept react-native-svg when globalClassNamePolyfill is false", () => {
    const config = withReactNativeCSS(emptyConfig(), {
      globalClassNamePolyfill: false,
      disableTypeScriptGeneration: true,
    });

    expect(resolveModule(config, APP, "react-native-svg", "ios")).toBe(SVG);
    expect(resolveModule(config, APP, "react-native-svg", "web")).toBe(SVG);
  });

  test('skips react-native-svg while keeping other polyfills when globalClassNamePolyfill is "no-svg"', () => {
    const config = withReactNativeCSS(emptyConfig(), {
      globalClassNamePolyfill: "no-svg",
      disableTypeScriptGeneration: true,
    });

    for (const platform of ["ios", "android", "web"]) {
      expect(resolveModule(config, APP, "react-native-svg", platform)).toBe(
        SVG,
      );
    }

    expect(resolveModule(config, APP, "react-native", "ios")).toBe(COMPONENTS);
    expect(
      resolveModule(config, APP, "react-native-safe-area-context", "ios"),
    ).toBe(SAFE_AREA_SHIM);
    expect(
      resolveModule(config, APP, "react-native-web/dist/exports/View", "web"),
    ).toBe(VIEW_SHIM);
  });
});
