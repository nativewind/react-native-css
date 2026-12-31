import { Animated } from "react-native";

import { render, screen } from "@testing-library/react-native";
import { styled, vars } from "react-native-css";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";

test.each([
  ["aspect-ratio: 16 / 9; aspect-ratio: auto", { aspectRatio: undefined }],
  [
    "aspect-ratio: 16 / 9; aspect-ratio: auto; aspect-ratio: 4 / 3",
    { aspectRatio: "4/3" },
  ],
  [
    "opacity: 0.4; aspect-ratio: auto; aspect-ratio: 4 / 3",
    { opacity: 0.4, aspectRatio: "4/3" },
  ],
  ["aspect-ratio: auto 4 / 3", { aspectRatio: "4/3" }],
])("%s", (declarations, style) => {
  registerCSS(`.my-class { ${declarations} }`);

  render(<View testID={testID} className="my-class" />);

  expect(screen.getByTestId(testID).props.style).toStrictEqual(style);
});

// A variable left to runtime. Reanimated throws on "auto" and on a list
test.each([
  ["--r: auto", "var(--r)", undefined],
  ["--r: AUTO", "var(--r)", undefined],
  ["--r: auto 4 / 3", "var(--r)", "4 / 3"],
  ["--r: 4 / 3 auto", "var(--r)", "4 / 3"],
  ["--r: auto 2", "var(--r)", "2"],
  ["--r: 4 / 3", "var(--r)", "4 / 3"],
  ["--r: 2", "var(--r)", 2],
  ["--w: 4; --h: 3", "var(--w) / var(--h)", "4 / 3"],
  ["--w: 4", "var(--w) / var(--h)", undefined],
  ["--h: 3", "var(--w) / var(--h)", undefined],
  // `auto` written beside a var() or as its fallback
  ["", "var(--r, auto)", undefined],
  ["", "var(--r, auto 4 / 3)", "4 / 3"],
  ["--r: 4 / 3", "auto var(--r)", "4 / 3"],
  ["--r: 4 / 3", "var(--r) auto", "4 / 3"],
  // A var() without a value makes the whole ratio invalid, and an empty one doesn't
  ["", "var(--r)", undefined],
  ["", "auto var(--r)", undefined],
  ["", "4 / 3 var(--r)", undefined],
  ["--w: 4; --h: 3", "var(--w) / var(--r) / var(--h)", undefined],
  ["--e: ;", "4 / 3 var(--e)", "4 / 3"],
  // Not a ratio
  ["--r: rotate(10deg)", "var(--r)", undefined],
  ["--r: blur(4px)", "var(--r)", undefined],
  ["--r: true", "var(--r)", undefined],
  ["--r: auto, 4 / 3", "var(--r)", undefined],
  ["--r: 4 / 3, 16 / 9", "var(--r)", undefined],
  ["--r: auto auto 4 / 3", "var(--r)", undefined],
  ["--r: auto 4 / 3 auto", "var(--r)", undefined],
  ["--r: 4 / auto 3", "var(--r)", undefined],
  ["--r: 4 / 3; --h: 2", "var(--r) / var(--h)", undefined],
  ["--w: 4; --h: 3", "var(--w) var(--h)", undefined],
  ["--r: red", "var(--r)", undefined],
])("%s; aspect-ratio: %s", (variables, value, aspectRatio) => {
  registerCSS(
    `.first { aspect-ratio: 1 } .second { ${variables}; aspect-ratio: ${value} }`,
    { inlineVariables: false },
  );

  render(<View testID={testID} className="first second" />);

  expect(screen.getByTestId(testID).props.style).toStrictEqual({ aspectRatio });
});

test.each([
  ["auto", undefined],
  ["auto 4/3", "4/3"],
  ["auto.5", undefined],
])("vars() sets %s", (ratio, aspectRatio) => {
  registerCSS(`.my-class { aspect-ratio: var(--r) }`);

  render(
    <View
      testID={testID}
      className="my-class"
      style={vars({ "--r": ratio })}
    />,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({ aspectRatio });
});

test("vars() sets an Animated.Value", () => {
  registerCSS(`.my-class { aspect-ratio: var(--r) }`);
  const AnimatedView = styled(Animated.View, { className: "style" });

  render(
    <AnimatedView
      testID={testID}
      className="my-class"
      style={vars({ "--r": new Animated.Value(1.5) as never })}
    />,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    aspectRatio: 1.5,
  });
});

test("a media query sets auto", () => {
  registerCSS(`
    .my-class { --r: 1; aspect-ratio: var(--r) }
    @media (min-width: 1px) { .my-class { --r: auto } }
  `);

  render(<View testID={testID} className="my-class" />);

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    aspectRatio: undefined,
  });
});

test.each(["var(--r, auto)", "auto var(--r)", "var(--r)"])(
  "%s !important removes a ratio without a warning",
  (value) => {
    const { warnings } = registerCSS(
      `.first { aspect-ratio: 1 } .second { aspect-ratio: ${value} !important }`,
    );

    render(<View testID={testID} className="first second" />);

    expect(screen.getByTestId(testID).props.style.aspectRatio).toBeUndefined();
    expect(warnings()).toStrictEqual({});
  },
);

test("auto twice is dropped", () => {
  registerCSS(`.first { aspect-ratio: 2 } .second { aspect-ratio: auto auto }`);

  render(<View testID={testID} className="first second" />);

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    aspectRatio: "2/1",
  });
});
