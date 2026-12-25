/**
 * @jest-environment node
 */
import { readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import { getDefaultConfig as getExpoDefaultConfig } from "@expo/metro-config";
import { getDefaultConfig as getRNDefaultConfig } from "@react-native/metro-config";
import {
  resolve as metroResolve,
  type ResolutionContext,
} from "metro-resolver";

type PackageJson = NonNullable<ReturnType<ResolutionContext["getPackage"]>>;

const PACKAGE_JSON = JSON.parse(
  readFileSync(resolve(__dirname, "../../../package.json"), "utf8"),
) as PackageJson & {
  exports: Record<string, unknown>;
};

const PACKAGE_ROOT = "/project/node_modules/react-native-css";
const PACKAGE_JSON_PATH = join(PACKAGE_ROOT, "package.json");
const ORIGIN = "/project/App.tsx";

const BARREL_WRAPPERS = [
  "ActivityIndicator",
  "Button",
  "FlatList",
  "Image",
  "ImageBackground",
  "KeyboardAvoidingView",
  "Pressable",
  "ScrollView",
  "SectionList",
  "Switch",
  "Text",
  "TextInput",
  "TouchableHighlight",
  "TouchableOpacity",
  "TouchableWithoutFeedback",
  "View",
  "VirtualizedList",
] as const;

const WILDCARD_COMPONENTS = [...BARREL_WRAPPERS, "SafeAreaProvider"] as const;

const EXPECTED_MODULE_INDEX = resolve(
  PACKAGE_ROOT,
  "dist/module/components/index.cjs",
);
const EXPECTED_COMMONJS_INDEX = resolve(
  PACKAGE_ROOT,
  "dist/commonjs/components/index.cjs",
);
const EXPECTED_SOURCE_INDEX = resolve(PACKAGE_ROOT, "src/components/index.cts");

const EXPECTED_SVG_MODULE = resolve(
  PACKAGE_ROOT,
  "dist/module/components/react-native-svg.js",
);
const EXPECTED_SVG_COMMONJS = resolve(
  PACKAGE_ROOT,
  "dist/commonjs/components/react-native-svg.js",
);

const EXISTING_FILES = new Set<string>([
  EXPECTED_MODULE_INDEX,
  EXPECTED_SVG_MODULE,
  EXPECTED_SVG_COMMONJS,
  resolve(PACKAGE_ROOT, "src/components/react-native-svg.tsx"),
  EXPECTED_COMMONJS_INDEX,
  EXPECTED_SOURCE_INDEX,
  resolve(PACKAGE_ROOT, "dist/module/components/copyComponentProperties.js"),
  resolve(PACKAGE_ROOT, "dist/commonjs/components/copyComponentProperties.js"),
  resolve(PACKAGE_ROOT, "src/components/copyComponentProperties.ts"),
  resolve(
    PACKAGE_ROOT,
    "dist/module/components/react-native-safe-area-context.js",
  ),
  resolve(
    PACKAGE_ROOT,
    "dist/module/components/react-native-safe-area-context.native.js",
  ),
  resolve(
    PACKAGE_ROOT,
    "dist/commonjs/components/react-native-safe-area-context.js",
  ),
  resolve(
    PACKAGE_ROOT,
    "dist/commonjs/components/react-native-safe-area-context.native.js",
  ),
  resolve(PACKAGE_ROOT, "src/components/react-native-safe-area-context.tsx"),
  resolve(
    PACKAGE_ROOT,
    "src/components/react-native-safe-area-context.native.tsx",
  ),
  ...WILDCARD_COMPONENTS.flatMap((name) => [
    resolve(PACKAGE_ROOT, `dist/module/components/${name}.js`),
    resolve(PACKAGE_ROOT, `dist/commonjs/components/${name}.js`),
    resolve(PACKAGE_ROOT, `src/components/${name}.tsx`),
  ]),
]);

const EXISTING_DIRS = new Set<string>([
  PACKAGE_ROOT,
  ...[...EXISTING_FILES].flatMap((filePath) => {
    const dirs: string[] = [];
    let current = dirname(filePath);
    while (current.startsWith(PACKAGE_ROOT)) {
      dirs.push(current);
      if (current === PACKAGE_ROOT) break;
      current = dirname(current);
    }
    return dirs;
  }),
]);

function resolveEntry({
  moduleName,
  platform,
  isESMImport,
  sourceExts,
  unstable_conditionNames,
  unstable_conditionsByPlatform,
  originModulePath = ORIGIN,
}: {
  moduleName: string;
  platform: string | null;
  isESMImport: boolean;
  sourceExts: readonly string[];
  unstable_conditionNames: readonly string[];
  unstable_conditionsByPlatform: Readonly<Record<string, readonly string[]>>;
  originModulePath?: string;
}): string {
  const context: ResolutionContext = {
    allowHaste: false,
    assetExts: new Set(),
    customResolverOptions: {},
    dev: false,
    disableHierarchicalLookup: false,
    doesFileExist: (filePath) =>
      filePath === PACKAGE_JSON_PATH || EXISTING_FILES.has(filePath),
    extraNodeModules: null,
    fileSystemLookup: (filePath) => {
      if (EXISTING_DIRS.has(filePath)) {
        return { exists: true, type: "d", realPath: filePath };
      }
      if (filePath === PACKAGE_JSON_PATH || EXISTING_FILES.has(filePath)) {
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
    originModulePath,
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

describe("package exports for components entries", () => {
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
      const fromImport = resolveEntry({
        ...expoResolver,
        moduleName,
        platform,
        isESMImport: true,
      });
      const fromRequire = resolveEntry({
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
      const fromImport = resolveEntry({
        ...rnResolver,
        moduleName,
        platform: "android",
        isESMImport: true,
      });
      const fromRequire = resolveEntry({
        ...rnResolver,
        moduleName,
        platform: "android",
        isESMImport: false,
      });

      expect(fromImport).toBe(EXPECTED_MODULE_INDEX);
      expect(fromRequire).toBe(fromImport);
    },
  );

  test.each(["android", "ios", "web"] as const)(
    "Expo resolves barrel require(./<Component>) and subpath react-native-css/components/<Component> to the same dist/module file on %s",
    (platform) => {
      const barrelEntry = resolveEntry({
        ...expoResolver,
        moduleName: "react-native-css/components",
        platform,
        isESMImport: true,
      });
      expect(barrelEntry).toBe(EXPECTED_MODULE_INDEX);

      for (const name of BARREL_WRAPPERS) {
        const expectedFile = resolve(
          PACKAGE_ROOT,
          `dist/module/components/${name}.js`,
        );
        const fromBarrel = resolveEntry({
          ...expoResolver,
          originModulePath: barrelEntry,
          moduleName: `./${name}`,
          platform,
          isESMImport: false,
        });
        const fromSubpathImport = resolveEntry({
          ...expoResolver,
          moduleName: `react-native-css/components/${name}`,
          platform,
          isESMImport: true,
        });
        const fromSubpathRequire = resolveEntry({
          ...expoResolver,
          moduleName: `react-native-css/components/${name}`,
          platform,
          isESMImport: false,
        });

        expect(fromBarrel).toBe(expectedFile);
        expect(fromSubpathImport).toBe(fromBarrel);
        expect(fromSubpathRequire).toBe(fromBarrel);
      }
    },
  );

  test.each(["android", "ios"] as const)(
    "@react-native/metro-config resolves barrel require(./<Component>) and subpath react-native-css/components/<Component> to the same dist/module file on %s",
    (platform) => {
      const barrelEntry = resolveEntry({
        ...rnResolver,
        moduleName: "react-native-css/components",
        platform,
        isESMImport: true,
      });
      expect(barrelEntry).toBe(EXPECTED_MODULE_INDEX);

      for (const name of BARREL_WRAPPERS) {
        const expectedFile = resolve(
          PACKAGE_ROOT,
          `dist/module/components/${name}.js`,
        );
        const fromBarrel = resolveEntry({
          ...rnResolver,
          originModulePath: barrelEntry,
          moduleName: `./${name}`,
          platform,
          isESMImport: false,
        });
        const fromSubpathImport = resolveEntry({
          ...rnResolver,
          moduleName: `react-native-css/components/${name}`,
          platform,
          isESMImport: true,
        });
        const fromSubpathRequire = resolveEntry({
          ...rnResolver,
          moduleName: `react-native-css/components/${name}`,
          platform,
          isESMImport: false,
        });

        expect(fromBarrel).toBe(expectedFile);
        expect(fromSubpathImport).toBe(fromBarrel);
        expect(fromSubpathRequire).toBe(fromBarrel);
      }
    },
  );

  test.each([
    ["Expo android", expoResolver, "android"],
    ["Expo ios", expoResolver, "ios"],
    ["Expo web", expoResolver, "web"],
    ["RN android", rnResolver, "android"],
    ["RN ios", rnResolver, "ios"],
  ] as const)(
    "%s resolves copyComponentProperties subpath identically to wrapper relative import",
    (_label, resolver, platform) => {
      const expected = resolve(
        PACKAGE_ROOT,
        "dist/module/components/copyComponentProperties.js",
      );
      const fromWrapper = resolveEntry({
        ...resolver,
        originModulePath: resolve(
          PACKAGE_ROOT,
          "dist/module/components/View.js",
        ),
        moduleName: "./copyComponentProperties.js",
        platform,
        isESMImport: true,
      });
      const fromImport = resolveEntry({
        ...resolver,
        moduleName: "react-native-css/components/copyComponentProperties",
        platform,
        isESMImport: true,
      });
      const fromRequire = resolveEntry({
        ...resolver,
        moduleName: "react-native-css/components/copyComponentProperties",
        platform,
        isESMImport: false,
      });

      expect(fromWrapper).toBe(expected);
      expect(fromImport).toBe(fromWrapper);
      expect(fromRequire).toBe(fromWrapper);
    },
  );

  test.each([
    ["Expo android", expoResolver, "android"],
    ["Expo ios", expoResolver, "ios"],
    ["Expo web", expoResolver, "web"],
    ["RN android", rnResolver, "android"],
    ["RN ios", rnResolver, "ios"],
  ] as const)(
    "%s resolves SafeAreaProvider subpath to dist/module/components/SafeAreaProvider.js",
    (_label, resolver, platform) => {
      const expected = resolve(
        PACKAGE_ROOT,
        "dist/module/components/SafeAreaProvider.js",
      );
      expect(
        resolveEntry({
          ...resolver,
          moduleName: "react-native-css/components/SafeAreaProvider",
          platform,
          isESMImport: true,
        }),
      ).toBe(expected);
      expect(
        resolveEntry({
          ...resolver,
          moduleName: "react-native-css/components/SafeAreaProvider",
          platform,
          isESMImport: false,
        }),
      ).toBe(expected);
    },
  );

  test.each([
    ["Expo android", expoResolver, "android"],
    ["Expo ios", expoResolver, "ios"],
    ["RN android", rnResolver, "android"],
    ["RN ios", rnResolver, "ios"],
  ] as const)(
    "%s resolves react-native-safe-area-context to dist/module .native.js",
    (_label, resolver, platform) => {
      const expectedNative = resolve(
        PACKAGE_ROOT,
        "dist/module/components/react-native-safe-area-context.native.js",
      );
      expect(
        resolveEntry({
          ...resolver,
          moduleName:
            "react-native-css/components/react-native-safe-area-context",
          platform,
          isESMImport: true,
        }),
      ).toBe(expectedNative);
      expect(
        resolveEntry({
          ...resolver,
          moduleName:
            "react-native-css/components/react-native-safe-area-context",
          platform,
          isESMImport: false,
        }),
      ).toBe(expectedNative);
    },
  );

  test("web / browser / import / require resolve react-native-safe-area-context to the web implementation (not .native.js)", () => {
    const expectedModuleWeb = resolve(
      PACKAGE_ROOT,
      "dist/module/components/react-native-safe-area-context.js",
    );
    const expectedCommonjsWeb = resolve(
      PACKAGE_ROOT,
      "dist/commonjs/components/react-native-safe-area-context.js",
    );

    // Expo web (import and require)
    expect(
      resolveEntry({
        ...expoResolver,
        moduleName:
          "react-native-css/components/react-native-safe-area-context",
        platform: "web",
        isESMImport: true,
      }),
    ).toBe(expectedModuleWeb);
    expect(
      resolveEntry({
        ...expoResolver,
        moduleName:
          "react-native-css/components/react-native-safe-area-context",
        platform: "web",
        isESMImport: false,
      }),
    ).toBe(expectedModuleWeb);

    // Generic browser bundler (e.g. Vite / Webpack)
    expect(
      resolveEntry({
        sourceExts: ["js", "mjs", "cjs"],
        unstable_conditionNames: ["browser"],
        unstable_conditionsByPlatform: {},
        moduleName:
          "react-native-css/components/react-native-safe-area-context",
        platform: null,
        isESMImport: true,
      }),
    ).toBe(expectedModuleWeb);
    expect(
      resolveEntry({
        sourceExts: ["js", "mjs", "cjs"],
        unstable_conditionNames: ["browser"],
        unstable_conditionsByPlatform: {},
        moduleName:
          "react-native-css/components/react-native-safe-area-context",
        platform: null,
        isESMImport: false,
      }),
    ).toBe(expectedModuleWeb);

    // Plain Node ESM (import) and CJS (require)
    expect(
      resolveEntry({
        sourceExts: ["js", "cjs", "mjs"],
        unstable_conditionNames: ["node"],
        unstable_conditionsByPlatform: {},
        moduleName:
          "react-native-css/components/react-native-safe-area-context",
        platform: null,
        isESMImport: true,
      }),
    ).toBe(expectedModuleWeb);
    expect(
      resolveEntry({
        sourceExts: ["js", "cjs", "mjs"],
        unstable_conditionNames: ["node"],
        unstable_conditionsByPlatform: {},
        moduleName:
          "react-native-css/components/react-native-safe-area-context",
        platform: null,
        isESMImport: false,
      }),
    ).toBe(expectedCommonjsWeb);
  });

  test.each([
    ["react-native-css/components", "dist/commonjs/components/index.cjs"],
    ["react-native-css/components/index", "dist/commonjs/components/index.cjs"],
    ["react-native-css/components/View", "dist/commonjs/components/View.js"],
    [
      "react-native-css/components/copyComponentProperties",
      "dist/commonjs/components/copyComponentProperties.js",
    ],
    [
      "react-native-css/components/react-native-safe-area-context",
      "dist/commonjs/components/react-native-safe-area-context.js",
    ],
  ])(
    "plain Node CJS still resolves %s to %s",
    (moduleName, expectedRelPath) => {
      const fromRequire = resolveEntry({
        sourceExts: ["js", "cjs", "mjs"],
        unstable_conditionNames: ["node"],
        unstable_conditionsByPlatform: {},
        moduleName,
        platform: null,
        isESMImport: false,
      });

      expect(fromRequire).toBe(resolve(PACKAGE_ROOT, expectedRelPath));
    },
  );

  test.each([
    ["react-native-css/components", "src/components/index.cts"],
    ["react-native-css/components/index", "src/components/index.cts"],
    ["react-native-css/components/View", "src/components/View.tsx"],
    [
      "react-native-css/components/copyComponentProperties",
      "src/components/copyComponentProperties.ts",
    ],
    [
      "react-native-css/components/react-native-safe-area-context",
      "src/components/react-native-safe-area-context.native.tsx",
    ],
  ])(
    '"source" condition continues resolving %s to %s for monorepo development',
    (moduleName, expectedRelPath) => {
      const fromSource = resolveEntry({
        sourceExts: [...expoResolver.sourceExts, "cts"],
        unstable_conditionNames: ["source", "react-native"],
        unstable_conditionsByPlatform: {},
        moduleName,
        platform: "android",
        isESMImport: true,
      });

      expect(fromSource).toBe(resolve(PACKAGE_ROOT, expectedRelPath));
    },
  );

  test.each(["android", "ios", "web"])(
    "Expo resolves react-native-css/components/react-native-svg on %s",
    (platform) => {
      expect(
        resolveEntry({
          ...expoResolver,
          moduleName: "react-native-css/components/react-native-svg",
          platform,
          isESMImport: true,
        }),
      ).toBe(EXPECTED_SVG_MODULE);
    },
  );

  test("plain Node CJS resolves react-native-css/components/react-native-svg to dist/commonjs", () => {
    expect(
      resolveEntry({
        sourceExts: ["js", "cjs", "mjs"],
        unstable_conditionNames: ["node"],
        unstable_conditionsByPlatform: {},
        moduleName: "react-native-css/components/react-native-svg",
        platform: null,
        isESMImport: false,
      }),
    ).toBe(EXPECTED_SVG_COMMONJS);
  });
});
