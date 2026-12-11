import { processColor } from "react-native";

import { act, render, screen } from "@testing-library/react-native";
import type { TransformOptions } from "lightningcss";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";
import { colorScheme } from "react-native-css/runtime";

import { lightningcssLoader } from "../../compiler/lightningcss-loader";

let mockLegacyScale = false;

// lightningcss before 1.30 hands an unresolved colour's rgb channels, and its hsl saturation and lightness, over in 0-1.
// This repo pins a later copy, so the wrapper below divides them down before the compiler reads them.
jest.mock("../../compiler/lightningcss-loader", () => {
  const actual = jest.requireActual<
    typeof import("../../compiler/lightningcss-loader")
  >("../../compiler/lightningcss-loader");

  function toLegacyScale(node: unknown) {
    if (typeof node !== "object" || node === null) {
      return;
    }

    if (
      "type" in node &&
      node.type === "unresolved-color" &&
      "value" in node &&
      typeof node.value === "object" &&
      node.value !== null &&
      "type" in node.value
    ) {
      const color = node.value as {
        type: unknown;
        r: number;
        g: number;
        b: number;
        s: number;
        l: number;
      };

      if (color.type === "rgb") {
        color.r /= 255;
        color.g /= 255;
        color.b /= 255;
      } else if (color.type === "hsl") {
        color.s /= 100;
        color.l /= 100;
      }
    }

    for (const value of Object.values(node)) {
      toLegacyScale(value);
    }
  }

  const legacyCopies = new WeakMap<object, unknown>();

  return {
    ...actual,
    lightningcssLoader: () => {
      const loaded = actual.lightningcssLoader();

      if (!mockLegacyScale) {
        return loaded;
      }

      // One wrapper per loaded copy, as the real loader returns one function per copy
      let lightningcss = legacyCopies.get(loaded.lightningcss) as
        | typeof loaded.lightningcss
        | undefined;

      if (!lightningcss) {
        lightningcss = ((options: TransformOptions<never>) => {
          const { visitor } = options;

          // The first pass prints CSS text, which a pre-1.30 copy prints the same way
          if (!visitor || options.include !== undefined) {
            return loaded.lightningcss(options);
          }

          const legacyVisitor: Record<string, unknown> = {};
          for (const [key, hook] of Object.entries(visitor)) {
            legacyVisitor[key] =
              typeof hook === "function"
                ? (node: unknown) => {
                    toLegacyScale(node);
                    return (hook as (node: unknown) => unknown)(node);
                  }
                : hook;
          }

          return loaded.lightningcss({ ...options, visitor: legacyVisitor });
        }) as typeof loaded.lightningcss;

        legacyCopies.set(loaded.lightningcss, lightningcss);
      }

      return {
        ...loaded,
        lightningcss,
        unresolvedColorScale: actual.unresolvedColorScale(lightningcss),
      };
    },
  };
});

afterEach(() => {
  mockLegacyScale = false;
});

// What Chromium, Firefox and WebKit compute with an alpha of 0.5
const COLORS = [
  ["rgb(51 102 153)", "rgba(51, 102, 153, 0.5)"],
  ["rgb(127.5 0 0)", "rgba(128, 0, 0, 0.5)"],
  ["rgb(50% 25% 10%)", "rgba(128, 64, 26, 0.5)"],
  ["hsl(120 50% 50%)", "rgba(64, 191, 64, 0.5)"],
  ["hsl(0 84.2% 60.2%)", "rgba(239, 68, 68, 0.5)"],
  ["hsl(33.3 47.4% 11.2%)", "rgba(42, 30, 15, 0.5)"],
] as const;

function withAlpha(color: string, alpha: string) {
  return `${color.slice(0, -1)} / ${alpha})`;
}

function renderedBackground() {
  const style: unknown = screen.getByTestId(testID).props.style;

  return typeof style === "object" &&
    style !== null &&
    "backgroundColor" in style &&
    typeof style.backgroundColor === "string"
    ? processColor(style.backgroundColor)
    : undefined;
}

test("the pinned lightningcss hands the channels over in the scale CSS writes them in", () => {
  expect(lightningcssLoader().unresolvedColorScale).toEqual({
    rgb: 1,
    hsl: 1,
  });
});

test("lightningcss before 1.30 is read in 0-1", () => {
  mockLegacyScale = true;

  expect(lightningcssLoader().unresolvedColorScale).toEqual({
    rgb: 255,
    hsl: 100,
  });
});

describe.each([
  ["lightningcss before 1.30", true],
  ["lightningcss 1.30 and later", false],
])("%s", (_, legacy) => {
  test.each(COLORS)("%s, alpha read at runtime", (color, expected) => {
    mockLegacyScale = legacy;

    registerCSS(
      `.parent { --a: 0.5; } .my-class { background-color: ${withAlpha(color, "var(--a)")}; }`,
      { inlineVariables: false },
    );

    render(
      <View className="parent">
        <View testID={testID} className="my-class" />
      </View>,
    );

    expect(renderedBackground()).toBe(processColor(expected));
  });

  test("light-dark() arms", () => {
    mockLegacyScale = legacy;

    registerCSS(`
      :root { color-scheme: light dark; }
      .my-class {
        background-color: light-dark(
          rgb(50% 25% 10% / var(--a, 0.5)),
          hsl(120 100% 50% / var(--a, 0.5))
        );
      }
    `);

    render(<View testID={testID} className="my-class" />);

    expect(renderedBackground()).toBe(processColor("rgba(128, 64, 26, 0.5)"));

    act(() => {
      colorScheme.set("dark");
    });

    expect(renderedBackground()).toBe(processColor("rgba(0, 255, 0, 0.5)"));

    act(() => {
      colorScheme.set("light");
    });
  });
});
