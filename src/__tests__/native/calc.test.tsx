import { Animated, StyleSheet } from "react-native";

import { render, screen } from "@testing-library/react-native";
import { styled, vars } from "react-native-css";
import { compile } from "react-native-css/compiler";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";

test("calc(10px + 100px)", () => {
  registerCSS(
    `.my-class {
        width: calc(10px + 100px);
      }`,
  );

  render(<View testID={testID} className="my-class" />);
  const component = screen.getByTestId(testID);

  expect(component.type).toBe("View");
  expect(component.props).toStrictEqual({
    children: undefined,
    style: {
      width: 110,
    },
    testID,
  });
});

test("calc(100% - 30px)", () => {
  registerCSS(
    `.my-class {
        width: calc(100% - 30px);
      }`,
  );

  render(<View testID={testID} className="my-class" />);
  const component = screen.getByTestId(testID);

  // React Native does not support calc() with a percentage value, so there should be no style
  expect(component.type).toBe("View");
  expect(component.props).toStrictEqual({
    children: undefined,
    testID,
  });
});

test("calc(2em * 3)", () => {
  registerCSS(
    `.my-class {
        width: calc(2em * 2);
        font-size: 5px
      }`,
  );

  render(<View testID={testID} className="my-class" />);
  const component = screen.getByTestId(testID);

  expect(component.type).toBe("View");
  expect(component.props).toStrictEqual({
    children: undefined,
    style: {
      width: 20,
      fontSize: 5,
    },
    testID,
  });
});

test("calc(2rem * 5)", () => {
  registerCSS(
    `.my-class {
        width: calc(2rem * 5)
      }`,
  );

  render(<View testID={testID} className="my-class" />);
  const component = screen.getByTestId(testID);

  expect(component.type).toBe("View");
  expect(component.props).toStrictEqual({
    children: undefined,
    style: {
      width: 140,
    },
    testID,
  });
});

test("calc(var(--variable) + 20px)", () => {
  registerCSS(
    `.my-class {
        --my-var: 100px;
        width: calc(var(--my-var) + 20px)
      }`,
  );

  render(<View testID={testID} className="my-class" />);
  const component = screen.getByTestId(testID);

  expect(component.type).toBe("View");
  expect(component.props).toStrictEqual({
    children: undefined,
    style: {
      width: 120,
    },
    testID,
  });
});

test("calc(var(--percent) + 20%)", () => {
  registerCSS(
    `.my-class {
          --percent: 10%;
        width: calc(var(--percent) + 20%)
      }`,
  );

  render(<View testID={testID} className="my-class" />);
  const component = screen.getByTestId(testID);

  expect(component.type).toBe("View");
  expect(component.props).toStrictEqual({
    children: undefined,
    style: {
      width: "30%",
    },
    testID,
  });
});

test("calc(var(--variable) + 20%)", () => {
  // React Native does not support calc() with a percentage value and a non-percentage unit, so this should be `undefined`
  registerCSS(
    `.my-class {
         --variable: 100px;
        width: calc(var(--variable) + 20%)
      }`,
  );

  render(<View testID={testID} className="my-class" />);
  const component = screen.getByTestId(testID);

  expect(component.type).toBe("View");
  expect(component.props).toStrictEqual({
    children: undefined,
    testID,
  });
});

test("calc(var(--percent) + 20px)", () => {
  // React Native does not support calc() with a percentage value and a non-percentage unit, so this should be `undefined`
  registerCSS(
    `.my-class {
        --percent: 10%;
        width: calc(var(--percent) + 20px)
      }`,
  );

  render(<View testID={testID} className="my-class" />);
  const component = screen.getByTestId(testID);

  expect(component.type).toBe("View");
  expect(component.props).toStrictEqual({
    children: undefined,
    testID,
  });
});

test("calc & colors", () => {
  registerCSS(
    `.my-class {
        --H: 100;
        --S: 100%;
        --L: 50%;
        background-color: hsl(
          calc(var(--H) + 20),
          calc(var(--S) - 10%),
          calc(var(--L) + 30%)
        )
      }`,
  );

  render(<View testID={testID} className="my-class" />);
  const component = screen.getByTestId(testID);

  expect(component.type).toBe("View");
  expect(component.props).toStrictEqual({
    children: undefined,
    style: {
      backgroundColor: "#9efa9e",
    },
    testID,
  });
});

test("infinity", () => {
  registerCSS(`.my-class {
    border-radius: calc(infinity * 1px);
  }`);

  render(<View testID={testID} className="my-class" />);
  const component = screen.getByTestId(testID);

  expect(component.type).toBe("View");
  expect(component.props.style).toStrictEqual({
    borderRadius: 9007199254740990,
  });
});

test("dynamic clamp prefers the minimum when bounds cross and follows new values", () => {
  registerCSS(`.test { width: clamp(var(--minimum), var(--preferred), var(--maximum)); }
    .crossed { --minimum: 100px; --preferred: 50px; --maximum: 20px; }
    .middle { --minimum: 20px; --preferred: 50px; --maximum: 100px; }
    .below { --minimum: 20px; --preferred: 10px; --maximum: 100px; }
    .above { --minimum: 20px; --preferred: 150px; --maximum: 100px; }`);
  const tree = (state: string) => (
    <View testID={testID} className={`test ${state}`} />
  );
  render(tree("crossed"));
  for (const [state, expected] of [
    ["crossed", 100],
    ["middle", 50],
    ["below", 20],
    ["above", 100],
    ["crossed", 100],
  ] as const) {
    screen.rerender(tree(state));
    expect(screen.getByTestId(testID).props.style.width).toBe(expected);
  }
});

test.each([
  ["calc(var(--angle) * -1)", "-6deg"],
  ["calc(-1 * var(--angle))", "-6deg"],
  ["calc(var(--angle) + 4deg)", "10deg"],
  ["calc((var(--angle) - 2deg) / 2)", "2deg"],
  ["calc(var(--half-turn) + 90deg)", "270deg"],
  ["calc(calc(var(--angle) * 2) * -1)", "-12deg"],
  // Invalid: an <angle> only adds to an <angle> and only multiplies a <number>
  ["calc(var(--angle) + 5)", undefined],
  ["calc(var(--angle) * var(--angle))", undefined],
  ["calc(var(--angle) * 50%)", undefined],
  ["calc(2 / var(--angle))", undefined],
  ["calc(var(--angle) / 0)", undefined],
  // React Native throws on the plain number this gives
  ["calc(var(--angle) / 2deg)", undefined],
  // React Native has no turn or grad, so the compiler writes them in degrees
  ["calc(var(--angle) 0.25turn)", undefined],
  ["calc(var(--angle) + 100grad)", "96deg"],
  ["calc(var(--angle) - 0.25turn)", "-84deg"],
  ["calc(var(--small) * 10000)", "5.7296deg"],
  ["calc(var(--small) + 6.1deg)", "6.1006deg"],
  ["calc(var(--decimal))", "6.1deg"],
])("angle: %s", (value, rotate) => {
  registerCSS(
    `.my-class {
        --angle: 6deg;
        --half-turn: 3.141592653589793rad;
        --small: 0.00001rad;
        --decimal: 6.1deg;
        transform: rotate(${value});
      }`,
    { inlineVariables: false },
  );

  render(<View testID={testID} className="my-class" />);

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    transform: rotate === undefined ? [] : [{ rotate }],
  });
});

// React Native throws on an angle in a translate
test.each([
  ["transform: translateX(calc(var(--angle) * 2))", { transform: [] }],
  ["transform: translateY(var(--angle))", { transform: [] }],
  ["transform: translate(calc(var(--angle) * 2), 4px)", { transform: [] }],
  ["translate: calc(var(--angle) * 2) 4px", {}],
  [
    "transform: translateX(calc(var(--percent) * 2))",
    { transform: [{ translateX: "50%" }] },
  ],
])("translate by an angle: %s", (declaration, style) => {
  registerCSS(`.my-class { --angle: 6deg; --percent: 25%; ${declaration}; }`, {
    inlineVariables: false,
  });

  render(<View testID={testID} className="my-class" />);

  expect(screen.getByTestId(testID).props.style ?? {}).toStrictEqual(style);
});

// CSS multiplies and divides an angle only by a number. A length or a time is one too by the time calc() reads it
test.each([
  ["rotate(calc(var(--angle) * 2px))", []],
  ["rotate(calc(var(--angle) / 2px))", []],
  ["rotate(calc(var(--angle) * 1vw))", []],
  ["rotate(calc(var(--angle) * var(--time)))", []],
  ["rotate(calc(var(--angle) * var(--length)))", []],
  // The second read of a variable is cached
  [
    "rotate(calc(var(--angle) * var(--time))) skewX(calc(var(--angle) * var(--time)))",
    [],
  ],
  [
    "translateX(calc(var(--length) + 2px)) rotate(calc(var(--angle) * var(--number)))",
    [{ translateX: 6 }, { rotate: "12deg" }],
  ],
])("an angle and another unit: %s", (value, transform) => {
  registerCSS(
    `.my-class {
        --angle: 6deg;
        --time: 2s;
        --length: 4px;
        --number: 2;
        transform: ${value};
      }`,
    { inlineVariables: false },
  );

  render(<View testID={testID} className="my-class" />);

  expect(screen.getByTestId(testID).props.style).toStrictEqual({ transform });
});

test("an angle times a number that depends on a media query in rem", () => {
  registerCSS(
    `:root { font-size: 16px; --number: 1 }
     @media (width >= 500px) { :root { font-size: 18px } }
     @media (width >= 20rem) { :root { --number: 2 } }
     .my-class { --angle: 6deg; transform: rotate(calc(var(--angle) * var(--number))) }`,
    { inlineVariables: false },
  );

  render(<View testID={testID} className="my-class" />);

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    transform: [{ rotate: "12deg" }],
  });
});

test.each([false, undefined] as const)(
  "an angle times a responsive ratio of lengths (inlineVariables: %s)",
  (inlineVariables) => {
    registerCSS(
      `.my-class { --angle: 6deg; --ratio: 1; transform: rotate(calc(var(--angle) * var(--ratio))) }
       @media (width >= 1px) { .my-class { --ratio: calc(20px / 10px) } }`,
      { inlineVariables },
    );

    render(<View testID={testID} className="my-class" />);

    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      transform: [{ rotate: "12deg" }],
    });
  },
);

test.each([
  "calc(var(--angle) * (20px / 10px))",
  "calc(var(--angle) * var(--length) / 10px)",
  "calc(var(--angle) * (2rem / 1rem))",
  "calc(var(--angle) * (var(--time) / 1s))",
])("units that cancel out beside an angle: %s", (value) => {
  registerCSS(
    `.my-class {
        --angle: 6deg;
        --length: 20px;
        --time: 2s;
        transform: rotate(${value});
      }`,
    { inlineVariables: false },
  );

  render(<View testID={testID} className="my-class" />);

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    transform: [{ rotate: "12deg" }],
  });
});

describe.each([
  ["inlined variables", undefined],
  ["kept variables", false],
] as const)("calc() with times, %s", (_, inlineVariables) => {
  const variables = `--angle: 6deg; --time: 2s; --second: 1s; --index: 3; --ratio: calc(var(--time) / var(--second))`;

  function renderDeclaration(declaration: string) {
    registerCSS(`.my-class { ${variables}; ${declaration}; }`, {
      inlineVariables,
    });
    render(<View testID={testID} className="my-class" />);
    return screen.getByTestId(testID).props.style as
      | Record<string, unknown>
      | undefined;
  }

  test.each([
    "calc(var(--angle) * calc(var(--time) / var(--second)))",
    "calc(var(--angle) * var(--ratio))",
    "calc(var(--angle) * var(--time) / 1s)",
    "calc(var(--angle) * max(calc(var(--time) / 1s), 1))",
    "calc(var(--angle) * min(calc(var(--time) / 1s), 3))",
    "calc(var(--angle) * clamp(1, calc(var(--time) / 1s), 3))",
    "calc(var(--angle) * max(var(--time), 1s) / 1s)",
  ])("times that cancel out beside an angle: %s", (value) => {
    expect(renderDeclaration(`transform: rotate(${value})`)).toStrictEqual({
      transform: [{ rotate: "12deg" }],
    });
  });

  test.each([
    "calc(var(--angle) * max(var(--time), 1s))",
    "calc(var(--angle) * min(var(--time), 1s))",
    "calc(var(--angle) * clamp(1s, var(--time), 3s))",
    "calc(var(--angle) * max())",
    "calc(var(--angle) * max(var(--time), 2) / 1s)",
    "calc(var(--angle) * max(10px, 1s) / 1px)",
  ])("an invalid angle is dropped: %s", (value) => {
    expect(renderDeclaration(`transform: rotate(${value})`)).toStrictEqual({
      transform: [],
    });
  });

  test.each([
    ["opacity: var(--ratio)", { opacity: 2 }],
    ["width: calc(10px * var(--ratio))", { width: 20 }],
    ["line-height: calc(10px * var(--ratio))", { lineHeight: 20 }],
    [
      "background-image: linear-gradient(calc(45deg * var(--time) / 1s), red, blue)",
      { experimental_backgroundImage: "linear-gradient(90deg, red, blue)" },
    ],
    [
      "transform: scale(calc(var(--angle) / 3deg))",
      { transform: [{ scaleX: 2 }, { scaleY: 2 }] },
    ],
  ])("units that cancel out: %s", (declaration, style) => {
    expect(renderDeclaration(declaration)).toStrictEqual(style);
  });

  test.each([
    ["transform: translateX(calc(10px + 1s))", { transform: [] }],
    ["transform: scale(calc(var(--time) + 1))", { transform: [] }],
    [
      "filter: blur(calc(2px + var(--time)))",
      { filter: [{ blur: undefined }] },
    ],
    ["width: max(var(--time), 10px)", {}],
    ["line-height: calc(var(--time) * 2)", {}],
  ])("a time beside another unit is dropped: %s", (declaration, style) => {
    expect(renderDeclaration(declaration)).toStrictEqual(style);
  });

  test.each([
    ["filter: hue-rotate(var(--turn))", { filter: [{ hueRotate: "90deg" }] }],
    [
      "background-image: linear-gradient(var(--turn), red, blue)",
      {
        experimental_backgroundImage: expect.stringMatching(
          /^linear-gradient\(90deg, /,
        ),
      },
    ],
  ])("a turn outside a transform: %s", (declaration, style) => {
    expect(renderDeclaration(`--turn: 0.25turn; ${declaration}`)).toStrictEqual(
      style,
    );
  });

  test("a time ratio in the animation shorthand is a count", () => {
    registerCSS(
      `@keyframes fade { from { opacity: 0; } to { opacity: 1; } }
      .my-class { ${variables}; animation: fade max(calc(var(--time) / 1s), 1) linear; }`,
      { inlineVariables },
    );
    render(<View testID={testID} className="my-class" />);
    expect(screen.getByTestId(testID)).toHaveAnimatedStyle({
      animationDuration: 0,
      animationIterationCount: 2,
    });
  });

  test("0 is an angle", () => {
    expect(
      renderDeclaration("--zero: 0; transform: rotate(var(--zero)) scale(2)"),
    ).toStrictEqual({
      transform: [{ rotate: "0deg" }, { scaleX: 2 }, { scaleY: 2 }],
    });
  });
});

test("times beside a variable that a media query sets", () => {
  registerCSS(`
    .my-class { --index: 1; transition: opacity calc(var(--index) * 100ms); }
    @media (width >= 1px) { .my-class { --index: 3; } }
    .list { --index: 1; transition-duration: calc(var(--index) * 100ms), 1s; }
    @media (width >= 1px) { .list { --index: 3; } }
  `);

  render(
    <>
      <View testID={testID} className="my-class" />
      <View testID="list" className="list" />
    </>,
  );

  expect(screen.getByTestId(testID)).toHaveAnimatedStyle({
    transitionDuration: [300],
  });
  expect(screen.getByTestId("list")).toHaveAnimatedStyle({
    transitionDuration: [300, 1000],
  });
});

// React Native throws on anything but deg and rad in a rotate or a skew
test.each([
  "transform: rotate(calc(var(--number) * 1))",
  "transform: rotate(calc(var(--time) / var(--second)))",
  "transform: rotateX(calc(var(--time) / var(--second)))",
  "transform: skewX(calc(var(--number) * 1))",
  "rotate: calc(var(--number) * 1)",
  "transform: rotate(calc(50% * 2))",
  "transform: rotate(var(--fraction))",
  "transform: rotateX(var(--percent))",
  "transform: skewX(var(--percent))",
  "rotate: var(--percent)",
  "transform: rotate(var(--list))",
  "transform: rotateX(var(--list))",
  "transform: skewX(var(--list))",
  'transform: rotate("  deg")',
])("no angle: %s", (declaration) => {
  for (const inlineVariables of [undefined, false] as const) {
    registerCSS(
      `.my-class { --number: 2; --percent: 50%; --fraction: 1 / 2; --list: 10deg 20deg; --time: 2s; --second: 1s; ${declaration}; }`,
      { inlineVariables },
    );

    render(<View testID={testID} className="my-class" />);

    const style = screen.getByTestId(testID).props.style as
      | Record<string, unknown>
      | undefined;
    expect(style?.transform ?? []).toStrictEqual([]);
    screen.unmount();
  }
});

// There is no inset outside a SafeAreaProvider
test("max() skips a safe area inset that isn't there", () => {
  registerCSS(
    `.my-class { padding-bottom: max(env(safe-area-inset-bottom), 16px); }`,
  );

  render(<View testID={testID} className="my-class" />);

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    paddingBottom: 16,
  });
});

test("an Animated value from vars() reaches an angle", () => {
  registerCSS(`.my-class { transform: rotateX(var(--angle)); }`);
  const angle = new Animated.Value(0.5).interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "90deg"],
  });

  const AnimatedView = styled(Animated.View, { className: "style" });
  render(
    <AnimatedView
      testID={testID}
      className="my-class"
      style={vars({ "--angle": angle as never })}
    />,
  );

  expect(
    StyleSheet.flatten(screen.getByTestId(testID).props.style as object),
  ).toStrictEqual({ transform: [{ rotateX: "45deg" }] });
});

// A length can be a plain number by the time a time beside it cancels out
test.each([
  ["calc(var(--five) + 10px * var(--two) / var(--one))", 25],
  ["calc(var(--number) + 10px * var(--two) / var(--one))", 25],
  ["calc(env(safe-area-inset-top, 5px) + 10px * var(--two) / var(--one))", 25],
  ["calc(var(--five) + 10px * var(--ratio))", 25],
  ["calc(50% + 10% * var(--two) / var(--one))", "70%"],
  ["calc(var(--five) + 10px * var(--two))", undefined],
  ["calc(10% * var(--two))", undefined],
])("a ratio of times beside a length or percentage: %s", (value, width) => {
  registerCSS(
    `.a { width: ${value} }
     .b { --five: 5px; --one: 1s; --two: 2s; --ratio: calc(2s / 1s) }`,
    { inlineVariables: false },
  );
  render(
    <View testID={testID} className="a b" style={vars({ "--number": 5 })} />,
  );
  expect(
    StyleSheet.flatten(screen.getByTestId(testID).props.style as object),
  ).toStrictEqual(width === undefined ? {} : { width });
});

test("calc(var(--radius) + 8px)", () => {
  registerCSS(
    `.my-class {
        --radius: 0.5rem;
        border-radius: calc(var(--radius) + 8px);
      }`,
  );

  render(<View testID={testID} className="my-class" />);
  const component = screen.getByTestId(testID);

  expect(component.type).toBe("View");
  expect(component.props.style).toStrictEqual({
    borderRadius: 15,
  });
});

test("calc(1rem - 4px)", () => {
  registerCSS(
    `.my-class {
        width: calc(1rem - 4px);
      }`,
  );

  render(<View testID={testID} className="my-class" />);
  const component = screen.getByTestId(testID);

  expect(component.type).toBe("View");
  expect(component.props.style).toStrictEqual({
    width: 10,
  });
});

test("min & max with mixed units", () => {
  registerCSS(
    `.my-class {
        width: min(1rem, 20px);
        height: max(10px, 0.5rem);
      }`,
  );

  render(<View testID={testID} className="my-class" />);
  const component = screen.getByTestId(testID);

  expect(component.type).toBe("View");
  expect(component.props.style).toStrictEqual({
    width: 14,
    height: 10,
  });
});

test("clamp with mixed units", () => {
  registerCSS(
    `.my-class {
        width: clamp(8px, 1rem, 20px);
      }`,
  );

  render(<View testID={testID} className="my-class" />);
  const component = screen.getByTestId(testID);

  expect(component.type).toBe("View");
  expect(component.props.style).toStrictEqual({
    width: 14,
  });
});

// lightningcss can't fold these, as only the runtime knows an em or a vw (7.5px here)
test.each([
  ["calc(1em + 4px)", 24],
  ["calc(1em - 4px)", 16],
  ["calc(100vw - 4rem)", 694],
  ["calc(-1 * (1em + 2px))", -22],
  ["max(12px, calc(1em + 1px))", 21],
  ["min(1em, 5px)", 5],
  ["clamp(8px, 2vw, 14px)", 14],
])("width: %s", (value, width) => {
  registerCSS(`.my-class { width: ${value}; font-size: 20px; }`);

  render(<View testID={testID} className="my-class" />);

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    fontSize: 20,
    width,
  });
});

// React Native has no ch, and can't add a length to a percentage
test.each([
  "calc(100% - 10px)",
  "calc(100% - 1em)",
  "min(100%, 20px)",
  "min(10ch, 20px)",
  "calc(10ch + 1px)",
])("%s is ignored, with a warning", (value) => {
  const compiled = compile(
    `.my-class { width: ${value}; translate: ${value} 0px; }`,
  );

  expect(compiled.stylesheet()).toStrictEqual({});
  expect(compiled.warnings().values?.width).toContain("calc()");
});

// A length and a bare number don't add up, so the value is invalid (css-values-4 §10.9)
test.each([
  "calc(1em + 5)",
  "calc(5 - 1vw)",
  "calc(var(--length) + 5)",
  "calc((1em + 2) * 3)",
  "min(1em, 5)",
  "max(var(--length), 5)",
  "clamp(1em, 5, 20px)",
])("width: %s is ignored", (value) => {
  registerCSS(`:root { --length: 10px; } .my-class { width: ${value}; }`);

  render(<View testID={testID} className="my-class" />);

  expect(screen.getByTestId(testID).props.style).toBeUndefined();
});
