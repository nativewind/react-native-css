/**
 * @jest-environment node
 */
import { join } from "path";

import { getDefaultConfig } from "@expo/metro-config";
import type { JsTransformOptions } from "metro-transform-worker";

import { transform } from "../../metro/metro-transformer";

type TransformerConfig = Parameters<typeof transform>[0];

jest.mock("@expo/metro-config", () => ({
  ...jest.requireActual<object>("@expo/metro-config"),
  unstable_transformerPath: require.resolve("./_expo-js-worker"),
}));

const PROJECT_ROOT = process.cwd();

// Expo's tree shaking (EXPO_UNSTABLE_TREE_SHAKING) sets `optimize`, and its serializer never finishes a module whose path ends in .css
test("a stylesheet is a wrapped module when Expo tree shaking is on", async () => {
  const { transformer } = getDefaultConfig(PROJECT_ROOT);

  const result = await transform(
    transformer as TransformerConfig,
    PROJECT_ROOT,
    join(PROJECT_ROOT, "src", "tree-shaking.css"),
    Buffer.from(`.a { color: red; }`),
    {
      dev: false,
      hot: false,
      minify: false,
      platform: "ios",
      type: "module",
      experimentalImportSupport: true,
      inlinePlatform: true,
      inlineRequires: false,
      unstable_transformProfile: "default",
      customTransformOptions: { optimize: "true" },
    } as JsTransformOptions,
  );

  const code = (result.output[0]?.data as { code: string }).code;

  expect(code).toMatch(/^__d\(function/);
  expect(code).not.toMatch(/^\s*(import|export)\b/m);
  expect(code).toContain("StyleCollection.inject(");
});
