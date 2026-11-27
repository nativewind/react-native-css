import { basename, dirname, resolve, sep } from "node:path";

import type { Plugin, Rollup } from "vite";

/**
 * The specifier `vite-plugin-rnw` and most React Native Web setups alias
 * `react-native` to. The alias is applied before user plugins run, so both
 * names have to be matched or the plugin silently never fires.
 */
const REACT_NATIVE_SPECIFIER = /^react-native(-web)?$/;

const COMPONENTS = "react-native-css/components";

const ESBUILD_PLUGIN_NAME = "react-native-css";

const packageRoot = resolve(
  __dirname,
  basename(dirname(__dirname)) === "src" ? "../.." : "../../..",
);
const thisModuleDist = resolve(packageRoot, "dist") + sep;
const thisModuleSrc = resolve(packageRoot, "src") + sep;
const INSTALLED_COPY = `${sep}node_modules${sep}react-native-css${sep}`;

/**
 * Serves the same purpose as `isFromThisModule` in the Metro resolvers and the
 * babel plugin: `react-native-css/components` re-exports `react-native`, and
 * each wrapper uses its base component at module scope, so redirecting our own
 * imports would create an initialization cycle.
 *
 * Like the babel plugin, this anchors on this package's `dist` and `src`
 * folders, from both the built output and `src`. Any other installed copy is
 * matched by its `node_modules` path. A bare `/react-native-css/` substring
 * would also match an app inside a folder of that name (this repo's example,
 * or a monorepo), and silently drop every className there.
 *
 * Vite also appends query suffixes to ids (`?v=`, `?import`), so strip those
 * before comparing.
 */
function isFromThisModule(importer: string | undefined): boolean {
  if (!importer) {
    return false;
  }

  const filename = importer.split("?")[0] ?? importer;

  return (
    filename.startsWith(thisModuleDist) ||
    filename.startsWith(thisModuleSrc) ||
    filename.includes(INSTALLED_COPY)
  );
}

/**
 * Vite plugin that enables `className` under Vite-based bundlers, the same way
 * `withReactNativeCSS` does for Metro.
 *
 * ```ts
 * // vite.config.ts
 * import { reactNativeCSS } from "react-native-css/vite";
 *
 * export default defineConfig({
 *   plugins: [reactNativeCSS()],
 * });
 * ```
 *
 * It applies the mapping `nativeResolver` already uses — resolve
 * `react-native` to `react-native-css/components`, which re-exports
 * `react-native` with the className-aware wrappers layered on top.
 *
 * `webResolver`'s approach (rewriting `react-native-web`'s internal module
 * paths) is deliberately not used here. Rollup resolvers do not run during
 * dependency pre-bundling, so it would require excluding `react-native-web`
 * from `optimizeDeps` and then re-adding each of its CommonJS dependencies by
 * hand. It also rewrites `react-native-web`'s own internal imports, which is
 * the circular-import crash in #380.
 */
export function reactNativeCSS(): Plugin {
  return {
    name: "react-native-css",
    enforce: "pre",

    config() {
      /**
       * Vite 8 pre-bundles with Rolldown, which runs Rollup-style `resolveId`
       * hooks. Its shim for esbuild plugins throws on `build.resolve`, which
       * fails dependency optimization outright, so register the hook itself.
       */
      const meta = (this as { meta?: { rolldownVersion?: string } } | undefined)
        ?.meta;
      if (meta?.rolldownVersion) {
        return {
          optimizeDeps: {
            rolldownOptions: {
              plugins: [{ name: ESBUILD_PLUGIN_NAME, resolveId }],
            },
          },
        } as never;
      }

      return {
        optimizeDeps: {
          /**
           * Pre-bundled dependencies are resolved by esbuild, which does not
           * run Rollup resolvers, so the same mapping is registered there.
           */
          esbuildOptions: {
            plugins: [
              {
                name: ESBUILD_PLUGIN_NAME,
                setup(build) {
                  build.onResolve(
                    { filter: REACT_NATIVE_SPECIFIER },
                    async (args) => {
                      if (isFromThisModule(args.importer)) {
                        return undefined;
                      }

                      const resolved = await build.resolve(COMPONENTS, {
                        kind: args.kind,
                        resolveDir: args.resolveDir,
                      });

                      return resolved.errors.length > 0 ? undefined : resolved;
                    },
                  );
                },
              },
            ],
          },
        },
      };
    },

    resolveId,
  };
}

async function resolveId(
  this: Pick<Rollup.PluginContext, "resolve">,
  source: string,
  importer: string | undefined,
  options: Parameters<Rollup.PluginContext["resolve"]>[2],
) {
  if (!REACT_NATIVE_SPECIFIER.test(source)) {
    return null;
  }

  if (isFromThisModule(importer)) {
    return null;
  }

  return this.resolve(COMPONENTS, importer, { ...options, skipSelf: true });
}

export default reactNativeCSS;
