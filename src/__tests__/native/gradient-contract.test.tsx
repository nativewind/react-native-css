import { render, screen } from "@testing-library/react-native";
import { VariableContextProvider, vars } from "react-native-css";
import { View } from "react-native-css/components";
import { registerCSS } from "react-native-css/jest";

// Exercise the native prop processor, which the component mock does not run.
const processBackgroundImage =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("react-native/Libraries/StyleSheet/processBackgroundImage")
    .default as (value: unknown) => unknown[];

test.each([
  "none",
  "linear-gradient(to right, red 0%, blue 100%)",
  "linear-gradient(45deg, red 10px, blue 40px)",
  "linear-gradient(to right, red, blue), linear-gradient(to bottom, black, white)",
])("native background image input: %s", (css) => {
  registerCSS(`.subject { background-image: ${css}; }`);
  render(<View testID="subject" className="subject" />);
  const value =
    screen.getByTestId("subject").props.style.experimental_backgroundImage;
  expect(() => processBackgroundImage(value)).not.toThrow();
  expect(processBackgroundImage(value)).toEqual(processBackgroundImage(css));
});

test("removing a gradient produces the native empty image value", () => {
  registerCSS(
    `.on { background-image: linear-gradient(red, blue); } .off { background-image: none; }`,
  );
  render(<View testID="subject" className="on" />);
  expect(
    processBackgroundImage(
      screen.getByTestId("subject").props.style.experimental_backgroundImage,
    ),
  ).toHaveLength(1);
  screen.rerender(<View testID="subject" className="off" />);
  expect(
    processBackgroundImage(
      screen.getByTestId("subject").props.style.experimental_backgroundImage,
    ),
  ).toEqual([]);
});

describe("color-interpolation-method stripping", () => {
  test.each([
    // Linear gradients: trailing, leading, standalone, mixed case
    [
      "linear-gradient(to right in oklab, red, blue)",
      "linear-gradient(to right, red, blue)",
    ],
    [
      "linear-gradient(90deg in oklab, red, blue)",
      "linear-gradient(90deg, red, blue)",
    ],
    [
      "linear-gradient(45deg in oklch longer hue, red, blue)",
      "linear-gradient(45deg, red, blue)",
    ],
    ["linear-gradient(in oklab, red, blue)", "linear-gradient(red, blue)"],
    [
      "linear-gradient(in oklch longer hue, red, blue)",
      "linear-gradient(red, blue)",
    ],
    [
      "linear-gradient(in oklab to right, red, blue)",
      "linear-gradient(to right, red, blue)",
    ],
    [
      "linear-gradient(in oklch longer hue 45deg, red, blue)",
      "linear-gradient(45deg, red, blue)",
    ],
    [
      "linear-gradient(to top right IN OKLAB, red, blue)",
      "linear-gradient(to top right, red, blue)",
    ],
    [
      "linear-gradient(to right in OKLCH Longer Hue, red, blue)",
      "linear-gradient(to right, red, blue)",
    ],
    // Radial gradients: standalone, trailing, leading
    ["radial-gradient(in oklab, red, blue)", "radial-gradient(red, blue)"],
    ["radial-gradient(in oklch, red, blue)", "radial-gradient(red, blue)"],
    [
      "radial-gradient(in oklch longer hue, red, blue)",
      "radial-gradient(red, blue)",
    ],
    [
      "radial-gradient(circle at center in oklab, red, blue)",
      "radial-gradient(circle at center, red, blue)",
    ],
    [
      "radial-gradient(in oklab circle at center, red, blue)",
      "radial-gradient(circle at center, red, blue)",
    ],
    [
      "radial-gradient(closest-side at 25% 25% in oklch shorter hue, red, blue)",
      "radial-gradient(closest-side at 25% 25%, red, blue)",
    ],
    [
      "radial-gradient(in oklch increasing hue closest-side at 25% 25%, red, blue)",
      "radial-gradient(closest-side at 25% 25%, red, blue)",
    ],
    // Radial gradients: shape/size only, position only
    [
      "radial-gradient(circle in oklab, red, blue)",
      "radial-gradient(circle, red, blue)",
    ],
    [
      "radial-gradient(in oklab circle, red, blue)",
      "radial-gradient(circle, red, blue)",
    ],
    [
      "radial-gradient(ellipse farthest-corner in oklab, red, blue)",
      "radial-gradient(ellipse farthest-corner, red, blue)",
    ],
    [
      "radial-gradient(in oklch longer hue ellipse farthest-corner, red, blue)",
      "radial-gradient(ellipse farthest-corner, red, blue)",
    ],
    [
      "radial-gradient(at center in oklab, red, blue)",
      "radial-gradient(at center, red, blue)",
    ],
    [
      "radial-gradient(in oklab at center, red, blue)",
      "radial-gradient(at center, red, blue)",
    ],
  ])("strips interpolation method: %s -> %s", (css, expected) => {
    registerCSS(`.subject { background-image: ${css}; }`);
    render(<View testID="subject" className="subject" />);
    const value =
      screen.getByTestId("subject").props.style.experimental_backgroundImage;
    expect(value).toBe(expected);
    const processed = processBackgroundImage(value);
    expect(processed).toHaveLength(1);
    expect(processed).toEqual(processBackgroundImage(expected));
  });

  test.each([
    "srgb",
    "srgb-linear",
    "display-p3",
    "display-p3-linear",
    "a98-rgb",
    "prophoto-rgb",
    "rec2020",
    "lab",
    "oklab",
    "xyz",
    "xyz-d50",
    "xyz-d65",
  ])("strips rectangular color space: %s", (space) => {
    registerCSS(
      `.subject { background-image: linear-gradient(to right in ${space}, red, blue); }`,
    );
    render(<View testID="subject" className="subject" />);
    const value =
      screen.getByTestId("subject").props.style.experimental_backgroundImage;
    expect(value).toBe("linear-gradient(to right, red, blue)");
    expect(processBackgroundImage(value)).toHaveLength(1);
  });

  test.each(
    (["hsl", "hwb", "lch", "oklch"] as const).flatMap((space) =>
      [
        "",
        " shorter hue",
        " longer hue",
        " increasing hue",
        " decreasing hue",
      ].map((method) => [`${space}${method}`] as const),
    ),
  )("strips polar interpolation method: in %s", (method) => {
    registerCSS(
      `.subject { background-image: linear-gradient(to right in ${method}, red, blue); }`,
    );
    render(<View testID="subject" className="subject" />);
    const value =
      screen.getByTestId("subject").props.style.experimental_backgroundImage;
    expect(value).toBe("linear-gradient(to right, red, blue)");
    expect(processBackgroundImage(value)).toHaveLength(1);
  });

  test("strips interpolation method from multi-layer unparsed background-image", () => {
    registerCSS(
      `.subject {
        background-image:
          linear-gradient(to right in oklab, red, blue),
          radial-gradient(circle at center in oklch longer hue, green, yellow);
      }`,
    );
    render(<View testID="subject" className="subject" />);
    const value =
      screen.getByTestId("subject").props.style.experimental_backgroundImage;
    expect(value).toBe(
      "linear-gradient(to right, red, blue), radial-gradient(circle at center, green, yellow)",
    );
    const processed = processBackgroundImage(value);
    expect(processed).toHaveLength(2);
    expect(processed).toEqual(
      processBackgroundImage(
        "linear-gradient(to right, red, blue), radial-gradient(circle at center, green, yellow)",
      ),
    );
  });

  test.each([true, false])(
    "strips interpolation method arriving through CSS variables (inlineVariables: %s)",
    (inlineVariables) => {
      registerCSS(
        `.subject {
          --pos: to right in oklab;
          --stops: var(--pos), red 0%, blue 100%;
          background-image: linear-gradient(var(--stops));
        }`,
        inlineVariables ? {} : { inlineVariables: false },
      );
      render(<View testID="subject" className="subject" />);
      const value =
        screen.getByTestId("subject").props.style.experimental_backgroundImage;
      expect(value).toBe("linear-gradient(to right, red 0%, blue 100%)");
      expect(processBackgroundImage(value)).toHaveLength(1);
    },
  );

  test("strips interpolation method arriving through VariableContextProvider and vars()", () => {
    registerCSS(
      `.from-ctx { background-image: linear-gradient(var(--pos), red, blue); }
       .from-stops { background-image: radial-gradient(var(--stops)); }`,
    );

    render(
      <VariableContextProvider
        value={{ "--pos": "to right in oklch longer hue" }}
      >
        <View testID="ctx" className="from-ctx" />
      </VariableContextProvider>,
    );
    const ctxValue =
      screen.getByTestId("ctx").props.style.experimental_backgroundImage;
    expect(ctxValue).toBe("linear-gradient(to right, red, blue)");
    expect(processBackgroundImage(ctxValue)).toHaveLength(1);

    render(
      <View
        testID="vars"
        className="from-stops"
        style={vars({ "--stops": "in oklab, red, blue" })}
      />,
    );
    const varsValue =
      screen.getByTestId("vars").props.style.experimental_backgroundImage;
    expect(varsValue).toBe("radial-gradient(red, blue)");
    expect(processBackgroundImage(varsValue)).toHaveLength(1);
  });

  test("preserves color names starting with 'in'", () => {
    registerCSS(
      `.subject { background-image: linear-gradient(indigo, indianred); }`,
    );
    render(<View testID="subject" className="subject" />);
    const value =
      screen.getByTestId("subject").props.style.experimental_backgroundImage;
    expect(processBackgroundImage(value)).toHaveLength(1);
  });

  test.each([
    "linear-gradient(to right in oklab longer hue, red, blue)",
    "linear-gradient(in oklab longer hue, red, blue)",
    "linear-gradient(to right in bogus, red, blue)",
    "linear-gradient(to in oklab right, red, blue)",
    "linear-gradient(in oklab to right in srgb, red, blue)",
    "linear-gradient(red, in oklab, blue)",
  ])(
    "does not turn invalid interpolation syntax into a valid gradient: %s",
    (css) => {
      registerCSS(`.subject { background-image: ${css}; }`);
      render(<View testID="subject" className="subject" />);
      const value =
        screen.getByTestId("subject").props.style.experimental_backgroundImage;
      expect(processBackgroundImage(value)).toEqual([]);
    },
  );

  test("does not strip an interpolation method placed in the middle of a radial-gradient prelude", () => {
    const css = "radial-gradient(circle in oklab at center, red, blue)";
    registerCSS(`.subject { background-image: ${css}; }`);
    render(<View testID="subject" className="subject" />);
    const value =
      screen.getByTestId("subject").props.style.experimental_backgroundImage;
    expect(value).toBe(css);
  });
});

describe("lengths in a gradient that reads a variable keep their unit", () => {
  test.each([
    [
      "linear-gradient(to top, var(--edge), transparent 72px)",
      "linear-gradient(to top, blue, transparent 72px)",
    ],
    [
      "linear-gradient(var(--edge) 10px, red)",
      "linear-gradient(blue 10px, red)",
    ],
    [
      "linear-gradient(red var(--pos), var(--edge) 0px)",
      "linear-gradient(red 12px, blue 0px)",
    ],
    [
      "linear-gradient(45deg, var(--edge) 25%, red 2rem)",
      "linear-gradient(45deg, blue 25%, red 28px)",
    ],
    [
      "radial-gradient(var(--edge) 4px, red 8px)",
      "radial-gradient(blue 4px, red 8px)",
    ],
  ])("%s", (css, expected) => {
    registerCSS(
      `.parent { --edge: blue; --pos: 12px; } .subject { background-image: ${css}; }`,
    );
    render(
      <View className="parent">
        <View testID="subject" className="subject" />
      </View>,
    );
    const value =
      screen.getByTestId("subject").props.style.experimental_backgroundImage;
    expect(value).toBe(expected);
    expect(processBackgroundImage(value)).toHaveLength(1);
  });
});

test.each([NaN, Infinity])(
  "a variable set to %s drops the gradient",
  (position) => {
    registerCSS(
      `.subject { background-image: linear-gradient(red var(--pos), blue); }`,
    );
    render(
      <View style={vars({ "--pos": position })}>
        <View testID="subject" className="subject" />
      </View>,
    );
    const value =
      screen.getByTestId("subject").props.style.experimental_backgroundImage;
    expect(processBackgroundImage(value)).toEqual([]);
  },
);
