/**
 * @jest-environment node
 */
import { readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { getDefaultConfig as getExpoDefaultConfig } from "@expo/metro-config";
import { getDefaultConfig as getRNDefaultConfig } from "@react-native/metro-config";
import {
  resolve as metroResolve,
  type ResolutionContext,
} from "metro-resolver";

type PackageJson = NonNullable<ReturnType<ResolutionContext["getPackage"]>>;

const PACKAGE_JSON = JSON.parse(
  readFileSync(resolve(__dirname, "../../../package.json"), "utf8"),
) as PackageJson;

const PACKAGE_ROOT = "/project/node_modules/react-native-css";
const PACKAGE_JSON_PATH = join(PACKAGE_ROOT, "package.json");
const ORIGIN = "/project/App.tsx";

const EXPECTED_MODULE_INDEX = resolve(
  PACKAGE_ROOT,
  "dist/module/components/index.cjs",
);
const EXPECTED_COMMONJS_INDEX = resolve(
  PACKAGE_ROOT,
  "dist/commonjs/components/index.cjs",
);

function resolveComponentsEntry({
  moduleName,
  platform,
  isESMImport,
  sourceExts,
  unstable_conditionNames,
  unstable_conditionsByPlatform,
}: {
  moduleName: string;
  platform: string | null;
  isESMImport: boolean;
  sourceExts: readonly string[];
  unstable_conditionNames: readonly string[];
  unstable_conditionsByPlatform: Readonly<Record<string, readonly string[]>>;
}): string {
  const existingFiles = new Set([
    EXPECTED_MODULE_INDEX,
    EXPECTED_COMMONJS_INDEX,
  ]);

  const context: ResolutionContext = {
    allowHaste: false,
    assetExts: new Set(),
    customResolverOptions: {},
    dev: false,
    disableHierarchicalLookup: false,
    doesFileExist: (filePath) =>
      filePath === PACKAGE_JSON_PATH || existingFiles.has(filePath),
    extraNodeModules: null,
    fileSystemLookup: (filePath) => {
      if (filePath === PACKAGE_ROOT) {
        return { exists: true, type: "d", realPath: filePath };
      }
      if (filePath === PACKAGE_JSON_PATH || existingFiles.has(filePath)) {
        return { exists: true, type: "f", realPath: filePath };
      }
      return { exists: false };
    },
    getPackage: (filePath) =>
      filePath === PACKAGE_JSON_PATH ? PACKAGE_JSON : null,
    getPackageForModule: (absoluteModulePath) =>
      absoluteModulePath === PACKAGE_ROOT ||
      absoluteModulePath.startsWith(`${PACKAGE_ROOT}/`)
        ? {
            rootPath: PACKAGE_ROOT,
            packageJson: PACKAGE_JSON,
            packageRelativePath: relative(PACKAGE_ROOT, absoluteModulePath),
          }
        : null,
    isESMImport,
    mainFields: ["react-native", "browser", "main"],
    nodeModulesPaths: ["/project/node_modules"],
    originModulePath: ORIGIN,
    preferNativePlatform: platform !== "web",
    redirectModulePath: (filePath) => filePath,
    resolveAsset: () => null,
    resolveHasteModule: () => null,
    resolveHastePackage: () => null,
    sourceExts,
    unstable_conditionNames,
    unstable_conditionsByPlatform,
    unstable_enablePackageExports: true,
    unstable_incrementalResolution: false,
    unstable_logWarning: () => undefined,
  };

  const resolution = metroResolve(context, moduleName, platform);
  if (resolution.type !== "sourceFile") {
    throw new Error(`Expected sourceFile resolution, got ${resolution.type}`);
  }
  return resolution.filePath;
}

describe("package exports for components entry", () => {
  const expoConfig = getExpoDefaultConfig(process.cwd());
  const rnConfig = getRNDefaultConfig(process.cwd());

  const expoResolver = {
    sourceExts: expoConfig.resolver.sourceExts,
    unstable_conditionNames: expoConfig.resolver.unstable_conditionNames,
    unstable_conditionsByPlatform:
      expoConfig.resolver.unstable_conditionsByPlatform,
  };

  const rnResolver = {
    sourceExts: rnConfig.resolver.sourceExts,
    unstable_conditionNames: rnConfig.resolver.unstable_conditionNames,
    unstable_conditionsByPlatform:
      rnConfig.resolver.unstable_conditionsByPlatform,
  };

  test.each([
    ["react-native-css/components", "android"],
    ["react-native-css/components", "ios"],
    ["react-native-css/components", "web"],
    ["react-native-css/components/index", "android"],
    ["react-native-css/components/index", "ios"],
    ["react-native-css/components/index", "web"],
  ])(
    "Expo resolves %s identically for import and require on %s",
    (moduleName, platform) => {
      const fromImport = resolveComponentsEntry({
        ...expoResolver,
        moduleName,
        platform,
        isESMImport: true,
      });
      const fromRequire = resolveComponentsEntry({
        ...expoResolver,
        moduleName,
        platform,
        isESMImport: false,
      });

      expect(fromImport).toBe(EXPECTED_MODULE_INDEX);
      expect(fromRequire).toBe(fromImport);
    },
  );

  test.each([
    "react-native-css/components",
    "react-native-css/components/index",
  ])(
    "@react-native/metro-config resolves %s identically for import and require",
    (moduleName) => {
      const fromImport = resolveComponentsEntry({
        ...rnResolver,
        moduleName,
        platform: "android",
        isESMImport: true,
      });
      const fromRequire = resolveComponentsEntry({
        ...rnResolver,
        moduleName,
        platform: "android",
        isESMImport: false,
      });

      expect(fromImport).toBe(EXPECTED_MODULE_INDEX);
      expect(fromRequire).toBe(fromImport);
    },
  );

  test.each([
    "react-native-css/components",
    "react-native-css/components/index",
  ])("plain Node CJS still resolves %s to dist/commonjs", (moduleName) => {
    const fromRequire = resolveComponentsEntry({
      sourceExts: ["js", "cjs", "mjs"],
      unstable_conditionNames: ["node"],
      unstable_conditionsByPlatform: {},
      moduleName,
      platform: null,
      isESMImport: false,
    });

    expect(fromRequire).toBe(EXPECTED_COMMONJS_INDEX);
  });
});
