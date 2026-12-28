import { screen } from "@testing-library/react-native";
import { View } from "react-native-css/components";
import { testID } from "react-native-css/jest";

import { render } from "./_tailwind";

const processTransform =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("react-native/Libraries/StyleSheet/processTransform").default as (
    transform: unknown,
  ) => unknown;
const processFilter =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("react-native/Libraries/StyleSheet/processFilter").default as (
    filter: unknown,
  ) => unknown[];

async function renderStyle(className: string, inlineVariables?: false) {
  await render(<View testID={testID} className={className} />, {
    extraCss: ":root { --angle: 6deg; }",
    inlineVariables,
  });

  const { style } = screen.getByTestId(testID).props as {
    style?: { transform?: unknown; filter?: unknown[] };
  };
  // React Native throws on a transform or filter it cannot read
  if (style?.transform) processTransform(style.transform);
  if (style?.filter) {
    expect(processFilter(style.filter)).toHaveLength(style.filter.length);
  }
  return style;
}

describe.each([
  ["inlined variables", undefined],
  ["kept variables", false],
] as const)("Tailwind angles in calc(), %s", (_, inlineVariables) => {
  test.each([
    ["-skew-x-6", [{ skewX: "-6deg" }]],
    ["-skew-y-6", [{ skewY: "-6deg" }]],
    ["-skew-6", [{ skewX: "-6deg" }, { skewY: "-6deg" }]],
    ["skew-x-6", [{ skewX: "6deg" }]],
    ["-skew-x-[0.1rad]", [{ skewX: "-5.7296deg" }]],
    ["-skew-x-(--angle)", [{ skewX: "-6deg" }]],
    ["-rotate-x-45", [{ rotateX: "-45deg" }]],
    ["-rotate-y-45", [{ rotateY: "-45deg" }]],
    ["rotate-x-45", [{ rotateX: "45deg" }]],
    ["-rotate-x-45 rotate-y-45", [{ rotateX: "-45deg" }, { rotateY: "45deg" }]],
    ["-rotate-x-45 -skew-y-6", [{ rotateX: "-45deg" }, { skewY: "-6deg" }]],
    ["rotate-z-45", [{ rotateZ: "45deg" }]],
    ["-rotate-z-45", [{ rotateZ: "-45deg" }]],
    ["rotate-z-45 skew-x-6", [{ rotateZ: "45deg" }, { skewX: "6deg" }]],
    [
      "-skew-x-6 translate-x-4",
      [{ translateX: 14 }, { translateY: 0 }, { skewX: "-6deg" }],
    ],
    // Lengths and percentages in calc()
    ["-translate-x-4", [{ translateX: -14 }, { translateY: 0 }]],
    ["-translate-x-1/2", [{ translateX: "-50%" }, { translateY: 0 }]],
  ])("%s", async (className, transform) => {
    expect(await renderStyle(className, inlineVariables)).toStrictEqual({
      transform,
    });
  });

  test.each([
    ["-hue-rotate-15", [{ hueRotate: "-15deg" }]],
    ["hue-rotate-15", [{ hueRotate: "15deg" }]],
    ["-hue-rotate-15 blur-sm", [{ blur: 8 }, { hueRotate: "-15deg" }]],
  ])("%s", async (className, filter) => {
    expect(await renderStyle(className, inlineVariables)).toStrictEqual({
      filter,
    });
  });

  test("-bg-linear-45", async () => {
    expect(
      await renderStyle(
        "-bg-linear-45 from-red-500 to-blue-500",
        inlineVariables,
      ),
    ).toStrictEqual({
      experimental_backgroundImage:
        "linear-gradient(-45deg, #fb2c36 0%, #2b7fff 100%)",
    });
  });
});
