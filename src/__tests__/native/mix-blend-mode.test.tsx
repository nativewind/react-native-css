import { render, screen } from "@testing-library/react-native";
import { compile } from "react-native-css/compiler";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";
import { VariableContextProvider } from "react-native-css/native";

const VALID_BLEND_MODES = [
  "normal",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
  "hue",
  "saturation",
  "color",
  "luminosity",
  "plus-lighter",
] as const;

test.each(VALID_BLEND_MODES)("supports mix-blend-mode: %s", (mode) => {
  const compiled = registerCSS(`.a { mix-blend-mode: ${mode}; }`);
  render(<View testID={testID} className="a" />);

  expect(compiled.warnings()).toStrictEqual({});
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    mixBlendMode: mode,
  });
});

test.each([
  ["MULTIPLY", "multiply"],
  ["Color-Dodge", "color-dodge"],
  ["PLUS-LIGHTER", "plus-lighter"],
])("normalizes %s to %s", (input, expected) => {
  const compiled = registerCSS(`.a { mix-blend-mode: ${input}; }`);
  render(<View testID={testID} className="a" />);

  expect(compiled.warnings()).toStrictEqual({});
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    mixBlendMode: expected,
  });
});

test("mix-blend-mode: unset clears an earlier blend mode", () => {
  const compiled = registerCSS(
    `.a { mix-blend-mode: multiply; } .b { mix-blend-mode: unset; }`,
  );
  render(<View testID={testID} className="a b" />);

  expect(compiled.warnings()).toStrictEqual({});
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    mixBlendMode: undefined,
  });
});

test.each([
  ["plus-darker", "plus-darker"],
  ["initial", "initial"],
  ["inherit", "inherit"],
  ["auto", "auto"],
  ["invalid", "invalid"],
  ["currentcolor", "currentcolor"],
  ['"multiply"', "multiply"],
  ["multiply screen", "multiply screen"],
  ["123", "123"],
  ["blur(2px)", "blur()"],
])(
  "drops unsupported value %s and attributes warning to mix-blend-mode",
  (value, expectedWarning) => {
    const compiled = compile(`.a { opacity: 0.5; mix-blend-mode: ${value}; }`);

    expect(compiled.warnings()).toStrictEqual({
      values: { "mix-blend-mode": [expectedWarning] },
    });
    expect(compiled.stylesheet().s).toStrictEqual([
      ["a", [{ d: [{ opacity: 0.5 }], s: [1, 1] }]],
    ]);
  },
);

test("inlines valid CSS variable values at compile time", () => {
  const compiled = registerCSS(
    `:root { --blend: multiply; } .a { mix-blend-mode: var(--blend); }`,
  );
  render(<View testID={testID} className="a" />);

  expect(compiled.warnings()).toStrictEqual({});
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    mixBlendMode: "multiply",
  });
});

test("warns and drops when an inlined CSS variable resolves to an unsupported value", () => {
  const compiled = compile(
    `:root { --blend: plus-darker; } .a { mix-blend-mode: var(--blend); }`,
  );

  expect(compiled.warnings()).toStrictEqual({
    values: { "mix-blend-mode": ["plus-darker"] },
  });
  expect(compiled.stylesheet().s).toBeUndefined();
});

test("resolves mix-blend-mode from a CSS variable at runtime", () => {
  const compiled = registerCSS(`.a { mix-blend-mode: var(--blend, screen); }`, {
    inlineVariables: false,
  });

  render(<View testID={testID} className="a" />);
  expect(compiled.warnings()).toStrictEqual({});
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    mixBlendMode: "screen",
  });

  render(
    <VariableContextProvider value={{ "--blend": "overlay" }}>
      <View testID="with-var" className="a" />
    </VariableContextProvider>,
  );
  expect(screen.getByTestId("with-var").props.style).toStrictEqual({
    mixBlendMode: "overlay",
  });
});

test("supports !important", () => {
  registerCSS(
    `.a { mix-blend-mode: screen !important; } .b { mix-blend-mode: multiply; }`,
  );
  render(<View testID={testID} className="a b" />);

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    mixBlendMode: "screen",
  });
});
