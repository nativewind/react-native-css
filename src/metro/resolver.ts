import { basename, dirname, resolve, sep } from "node:path";

import type {
  CustomResolutionContext,
  CustomResolver,
  Resolution,
} from "metro-resolver";

import { allowedModules } from "../babel/allowedModules";

const thisModuleDist = resolve(__dirname, "../../../dist");
const thisModuleSrc = resolve(__dirname, "../../../src");
const workletsShimDir = `${sep}react-native-worklets${sep}bundleMode${sep}shims${sep}`;
let warnedWorkletsOrder = false;

function isFromThisModule(filename: string): boolean {
  return (
    filename.startsWith(thisModuleDist) || filename.startsWith(thisModuleSrc)
  );
}

function warnIfWorkletsWrapsUs(
  resolver: CustomResolver,
  context: CustomResolutionContext,
  platform: string | null,
) {
  if (warnedWorkletsOrder) return;

  // Probe the resolver below us with a non-shim origin. When react-native-css
  // wraps bundle mode (the right order), worklets answers with the shim. When
  // bundle mode wraps us instead, it intercepts bare `react-native` imports
  // before we see them, so globalClassNamePolyfill silently stops applying.
  try {
    const probe = resolver(
      {
        ...context,
        originModulePath: resolve(
          dirname(context.originModulePath),
          "..",
          "index.js",
        ),
      },
      "react-native",
      platform,
    );
    if (
      probe.type === "sourceFile" &&
      probe.filePath.includes(workletsShimDir)
    ) {
      return;
    }
  } catch {
    return;
  }

  warnedWorkletsOrder = true;
  console.warn(
    "react-native-css: react-native-worklets bundle mode is wrapping withReactNativeCSS/withNativewind, " +
      "so globalClassNamePolyfill cannot intercept `react-native` imports and `className` will not apply. " +
      "Apply withReactNativeCSS/withNativewind outside getBundleModeMetroConfig " +
      "(e.g. withNativewind(getBundleModeMetroConfig(config))).",
  );
}

export interface ResolverOptions {
  includeSvg?: boolean | undefined;
}

export function nativeResolver(
  resolver: CustomResolver,
  context: CustomResolutionContext,
  moduleName: string,
  platform: string | null,
  options?: ResolverOptions,
): Resolution {
  const resolution = resolver(context, moduleName, platform);
  const isInternal = isFromThisModule(context.originModulePath);
  const isReactNativeIndex = context.originModulePath.endsWith(
    `${sep}react-native${sep}index.js`,
  );
  // react-native-worklets' bundle mode resolves `react-native` to a shim that re-exports it.
  // The shim needs the real package: our components import `react-native` back through it.
  const isWorkletsShim = context.originModulePath.includes(workletsShimDir);

  if (isWorkletsShim && moduleName === "react-native") {
    warnIfWorkletsWrapsUs(resolver, context, platform);
    return resolution;
  }

  if (
    isInternal ||
    resolution.type !== "sourceFile" ||
    isReactNativeIndex ||
    isWorkletsShim
  ) {
    return resolution;
  }

  if (moduleName === "react-native") {
    return resolver(context, `react-native-css/components`, platform);
  } else if (moduleName === "react-native-safe-area-context") {
    return resolver(
      context,
      `react-native-css/components/react-native-safe-area-context`,
      platform,
    );
  } else if (
    options?.includeSvg !== false &&
    moduleName === "react-native-svg"
  ) {
    return resolver(
      context,
      `react-native-css/components/react-native-svg`,
      platform,
    );
  } else if (
    resolution.filePath.includes(`${sep}react-native${sep}Libraries${sep}`)
  ) {
    const filename = basename(resolution.filePath.split(sep).at(-1) ?? "");
    const module = filename.split(".").at(0);

    if (module && allowedModules.has(module)) {
      return resolver(
        context,
        `react-native-css/components/${module}`,
        platform,
      );
    }
  }

  return resolution;
}

export function webResolver(
  resolver: CustomResolver,
  context: CustomResolutionContext,
  moduleName: string,
  platform: string | null,
  options?: ResolverOptions,
): Resolution {
  const resolution = resolver(context, moduleName, platform);

  if (
    // Don't include our internal files
    isFromThisModule(context.originModulePath) ||
    // Only operate on source files
    resolution.type !== "sourceFile"
  ) {
    return resolution;
  }

  if (options?.includeSvg !== false && moduleName === "react-native-svg") {
    return resolver(
      context,
      `react-native-css/components/react-native-svg`,
      platform,
    );
  }

  if (
    // Skip anything that isn't importing from `react-native-web`
    !resolution.filePath.includes(`${sep}react-native-web${sep}`) ||
    // Skip internal react-native-web files
    resolution.filePath.includes(`${sep}react-native-web${sep}dist${sep}vendor`)
  ) {
    return resolution;
  }

  // We only care about `react-native-web/<segment>/<segment>/<module>/index.js` components
  const segments = resolution.filePath.split(sep);
  const isIndex = segments.at(-1)?.startsWith("index.");
  const module = segments.at(-2);

  if (
    !isIndex ||
    !module ||
    !allowedModules.has(module) ||
    module === "VirtualizedList"
  ) {
    return resolution;
  }

  return resolver(context, `react-native-css/components/${module}`, platform);
}
