import type { JsTransformOptions } from "metro-transform-worker";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const expo = require(
  jest.requireActual<{ unstable_transformerPath: string }>("@expo/metro-config")
    .unstable_transformerPath,
) as typeof import("metro-transform-worker");

// Expo's own worker for code; a stylesheet asked for on web comes back as its CSS, since Expo's CSS step needs ESM support that Jest lacks
export function transform(
  config: Parameters<typeof expo.transform>[0],
  projectRoot: string,
  filename: string,
  data: Buffer,
  options: JsTransformOptions,
) {
  return options.platform === "web" && filename.endsWith(".css")
    ? Promise.resolve({ output: [{ data: { css: { code: data } } }] })
    : expo.transform(config, projectRoot, filename, data, options);
}
