/* eslint-disable @typescript-eslint/no-require-imports */
import { dirname, resolve } from "node:path";

import type { transform } from "lightningcss";

export function lightningcssLoader() {
  let lightningcssPath: string | undefined;

  // Try to resolve the path to lightningcss from the @expo/metro-config package
  // lightningcss is a direct dependency of @expo/metro-config
  try {
    lightningcssPath = require.resolve("lightningcss", {
      paths: [
        require
          .resolve("@expo/metro-config/package.json")
          .replace("/package.json", ""),
      ],
    });
  } catch {
    // Intentionally left empty
  }

  // If @expo/metro-config is not being used (non-metro bundler?), try and resolve it directly
  try {
    lightningcssPath ??= require.resolve("lightningcss");
  } catch {
    // Intentionally left empty
  }

  if (!lightningcssPath) {
    throw new Error(
      "react-native-css was unable to determine the path to lightningcss",
    );
  }

  const { transform: lightningcss, Features } = require(
    lightningcssPath,
  ) as typeof import("lightningcss");

  let version: unknown;
  try {
    // Lightning CSS keeps its entry in node/ and does not export package.json.
    // Resolve relative to the selected copy, not the consumer or this loader.
    const packageJSON = require(
      resolve(dirname(lightningcssPath), "../package.json"),
    ) as Record<string, unknown>;
    version = packageJSON.version;
  } catch {
    // Some bundlers do not retain package metadata. Loading remains supported.
  }

  if (version === "1.30.2") {
    throw new Error(
      "[react-native-css] lightningcss version 1.30.2 has a critical bug that breaks compilation. Upgrade lightningcss to 1.31.0 or later, or pin it to 1.30.1.",
    );
  }

  return {
    lightningcss,
    Features,
    unresolvedColorScale: unresolvedColorScale(lightningcss),
  };
}

/**
 * What an unresolved colour's channels are multiplied by to reach the scale CSS writes them in:
 * rgb channels in 0-255, hsl saturation and lightness in 0-100
 */
export interface UnresolvedColorScale {
  rgb: number;
  hsl: number;
}

const unresolvedColorScales = new WeakMap<
  typeof transform,
  UnresolvedColorScale
>();

/**
 * lightningcss hands over `rgb(… / var(--a))` and `hsl(… / var(--a))` with the channels resolved.
 * Up to 1.29 it gives them in 0-1; from 1.30 on, in the scale CSS writes them in.
 * The package metadata that names the version is not always there, so this asks the loaded copy, once.
 */
export function unresolvedColorScale(
  lightningcss: typeof transform,
): UnresolvedColorScale {
  const cached = unresolvedColorScales.get(lightningcss);
  if (cached) {
    return cached;
  }

  const scale: UnresolvedColorScale = { rgb: 1, hsl: 1 };

  lightningcss({
    filename: "unresolved-color-scale.css",
    code: new TextEncoder().encode(
      ".a { color: rgb(255 0 0 / var(--a)); background-color: hsl(0 100% 50% / var(--a)); }",
    ),
    visitor: {
      Declaration(declaration) {
        if (declaration.property !== "unparsed") {
          return;
        }

        for (const token of declaration.value.value) {
          if (token.type !== "unresolved-color") {
            continue;
          }

          const color = token.value;
          if (color.type === "rgb" && color.r <= 1) {
            scale.rgb = 255;
          } else if (color.type === "hsl" && color.s <= 1) {
            scale.hsl = 100;
          }
        }
      },
    },
  });

  unresolvedColorScales.set(lightningcss, scale);

  return scale;
}
