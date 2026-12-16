/* eslint-disable */
import { versions } from "node:process";

import type { MetroConfig } from "metro-config";

import { type CompilerOptions } from "../compiler";
import { getCacheVersion } from "./cache-version";
import { nativeResolver, webResolver } from "./resolver";
import { setupTypeScript } from "./typescript";
import type { WarningLevel } from "./warnings";

export type GlobalClassNamePolyfill = boolean | "no-svg";

export interface WithReactNativeCSSOptions extends CompilerOptions {
  /* Specify the path to the TypeScript environment file. Defaults types-env.d.ts */
  typescriptEnvPath?: string | undefined;
  /* Disable generation of the types-env.d.ts file. Defaults false */
  disableTypeScriptGeneration?: boolean | undefined;
  /**
   * Add className to all React Native primitives (and third-party shims such
   * as `react-native-safe-area-context` and `react-native-svg`). Defaults false.
   *
   * Pass `"no-svg"` to keep the polyfill for `react-native` and
   * `react-native-safe-area-context` while leaving `react-native-svg` imports
   * untouched.
   *
   * On web, `Animated.View`, `Animated.Text` and `Animated.Image` only accept
   * className when this is enabled: the babel preset leaves react-native-web's
   * own files alone. Without it, wrap the component yourself, e.g.
   * `Animated.createAnimatedComponent(View)` or `styled(Animated.View)`.
   */
  globalClassNamePolyfill?: GlobalClassNamePolyfill | undefined;
  hexColors?: boolean | undefined;
  /** How native builds print the compiler's warnings. Defaults "summary" */
  warnings?: WarningLevel | undefined;
}

export type { WarningLevel } from "./warnings";

const metroOverrideResolution = {
  type: "sourceFile",
  filePath: require.resolve("./override"),
};

export function withReactNativeCSS<
  T extends MetroConfig | (() => Promise<MetroConfig>),
>(config: T, options?: WithReactNativeCSSOptions): T {
  if (typeof config === "function") {
    return (async () => {
      return withReactNativeCSS(await config(), options);
    }) as T;
  }

  if (Number(versions.node.split(".")[0]) < 20) {
    throw new Error("react-native-css only supports NodeJS >20");
  }

  const {
    disableTypeScriptGeneration,
    typescriptEnvPath,
    globalClassNamePolyfill = false,
  } = options || {};

  if (disableTypeScriptGeneration !== true) {
    setupTypeScript(typescriptEnvPath, undefined, config.projectRoot);
  }

  return {
    ...config,
    cacheVersion: getCacheVersion(config.cacheVersion, options),
    transformerPath: require.resolve("./metro-transformer"),
    transformer: {
      ...config.transformer,
      reactNativeCSS: options,
    },
    resolver: {
      ...config.resolver,
      sourceExts: [...(config?.resolver?.sourceExts || []), "css"],
      resolveRequest: (context, moduleName, platform) => {
        if (moduleName.includes("react-native-css-metro-override")) {
          return metroOverrideResolution;
        }

        const parentResolver =
          config.resolver?.resolveRequest ?? context.resolveRequest;

        // Don't hijack the resolution of react-native imports
        if (!globalClassNamePolyfill) {
          return parentResolver(context, moduleName, platform);
        }

        const resolver = platform === "web" ? webResolver : nativeResolver;
        const resolved = resolver(
          parentResolver,
          context,
          moduleName,
          platform,
          { includeSvg: globalClassNamePolyfill !== "no-svg" },
        );

        return resolved;
      },
    },
  };
}
