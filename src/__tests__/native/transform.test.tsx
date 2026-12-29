import { Animated, StyleSheet } from "react-native";

import { render, screen } from "@testing-library/react-native";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";
import { vars } from "react-native-css/native";
import { makeMutable } from "react-native-reanimated";

describe("translate", () => {
  test("parsed", () => {
    registerCSS(`.my-class { translate: 10%; }`);
    const component = render(
      <View testID={testID} className="my-class" />,
    ).getByTestId(testID);

    expect(component.props.style).toStrictEqual({
      transform: [{ translateX: "10%" }, { translateY: 0 }],
    });
  });

  test("unparsed", () => {
    registerCSS(`
      :root {
        --translate-x: 2;
        --translate-y: 3;
      }
      .my-class { translate: var(--translate-x) var(--translate-y); }`);
    const component = render(
      <View testID={testID} className="my-class" />,
    ).getByTestId(testID);

    expect(component.props.style).toStrictEqual({
      transform: [{ translateX: 2 }, { translateY: 3 }],
    });
  });
});

describe("scale", () => {
  test("parsed", () => {
    registerCSS(`.my-class { scale: 2 3; }`);
    const component = render(
      <View testID={testID} className="my-class" />,
    ).getByTestId(testID);

    expect(component.props.style).toStrictEqual({
      transform: [{ scaleX: 2 }, { scaleY: 3 }],
    });
  });

  test("unparsed", () => {
    registerCSS(`
      .my-class { 
        --scale-x: 2%;
        --scale-y: 2%;
        scale: var(--scale-x) var(--scale-y); 
      }
    `);
    const component = render(
      <View testID={testID} className="my-class" />,
    ).getByTestId(testID);

    expect(component.props.style).toStrictEqual({
      transform: [{ scaleX: 0.02 }, { scaleY: 0.02 }],
    });
  });

  test("unparsed - different values", () => {
    registerCSS(`
      :root {
        --scale-x: 2;
        --scale-y: 3;
      }
      .my-class { scale: var(--scale-x) var(--scale-y); }`);
    const component = render(
      <View testID={testID} className="my-class" />,
    ).getByTestId(testID);

    expect(component.props.style).toStrictEqual({
      transform: [{ scaleX: 2 }, { scaleY: 3 }],
    });
  });
});

describe("transform", () => {
  test("translateX percentage", () => {
    registerCSS(`.my-class { transform: translateX(10%); }`);
    const component = render(
      <View testID={testID} className="my-class" />,
    ).getByTestId(testID);

    expect(component.props.style).toStrictEqual({
      transform: [{ translateX: "10%" }],
    });
  });

  test("translateY percentage", () => {
    registerCSS(`.my-class { transform: translateY(10%); }`);

    const component = render(
      <View testID={testID} className="my-class" />,
    ).getByTestId(testID);

    expect(component.props.style).toStrictEqual({
      transform: [{ translateY: "10%" }],
    });
  });

  test("rotate-180", () => {
    registerCSS(`.my-class { transform: rotate(180deg); }`);

    const component = render(
      <View testID={testID} className="my-class" />,
    ).getByTestId(testID);

    expect(component.props.style).toStrictEqual({
      transform: [{ rotate: "180deg" }],
    });
  });

  test("rotate-x-45", () => {
    registerCSS(`
.rotate-45 {
  --tw-rotate-x: rotateX(45deg);
  transform: var(--tw-rotate-x) var(--tw-rotate-y) var(--tw-rotate-z) var(--tw-skew-x) var(--tw-skew-y);
}`);

    const component = render(
      <View testID={testID} className="rotate-45" />,
    ).getByTestId(testID);

    expect(component.props.style).toStrictEqual({
      transform: [{ rotateX: "45deg" }],
    });
  });

  test("unparsed translateX percentage", () => {
    registerCSS(
      `.my-class { transform: var(--test); --test: translateX(20%) }`,
    );
    const component = render(
      <View testID={testID} className="my-class" />,
    ).getByTestId(testID);

    expect(component.props.style).toStrictEqual({
      transform: [{ translateX: "20%" }],
    });
  });

  test("multiple", () => {
    registerCSS(`.my-class { transform: translateX(10%) scaleX(2); }`);

    const component = render(
      <View testID={testID} className="my-class" />,
    ).getByTestId(testID);

    expect(component.props.style).toStrictEqual({
      transform: [{ translateX: "10%" }, { scaleX: 2 }],
    });
  });
});

function renderStyle(css: string): unknown {
  registerCSS(css);

  return render(
    <View testID={testID} className="earlier my-class" />,
  ).getByTestId(testID).props.style;
}

// A second definition keeps each variable from being inlined, so it resolves at runtime
const decoy = `.decoy { --sx: 9; --sy: 9; --t: 9px; --offset: 1px; --s: 1; --x: 9px; --y: 9px; --r: 9deg; }`;

describe("a var() fallback that is a function gives what it would on its own", () => {
  // --none and --missing are never set. .other stops the compiler inlining the rest
  const variables = `
    .my-class { font-size: 10px; --a: 5px; --s: 2; --d: 5deg; --t: translateX(5px); }
    .other { --a: 0px; --s: 0; --d: 0deg; --t: none; }
  `;

  test.each([
    ["translateX(var(--none, var(--a)))", [{ translateX: 5 }]],
    ["translateY(var(--none, 1em))", [{ translateY: 10 }]],
    ["translateX(var(--none, calc(1px + var(--a))))", [{ translateX: 6 }]],
    [
      "translateX(getPixelSizeForLayoutSize(var(--none, var(--a))))",
      [{ translateX: 10 }],
    ],
    ["scaleX(var(--none, var(--s)))", [{ scaleX: 2 }]],
    ["rotateX(var(--none, var(--d)))", [{ rotateX: "5deg" }]],
    ["skewY(var(--none, var(--d)))", [{ skewY: "5deg" }]],
    ["var(--none, translateX(5px))", [{ translateX: 5 }]],
    ["var(--none, var(--t))", [{ translateX: 5 }]],
    // css-variables-1 §3: one var() without a value invalidates the whole declaration
    ["translateX(var(--none, var(--missing))) rotate(5deg)", []],
    ["translate(var(--none, var(--missing)), 10px)", []],
    ["scale(2, var(--none, var(--missing)))", []],
    ["var(--none, var(--missing))", []],
  ])("transform: %s", (value, transform) => {
    registerCSS(`${variables} .my-class { transform: ${value}; }`);
    render(<View testID={testID} className="my-class" />);

    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      fontSize: 10,
      transform,
    });
  });

  test.each([
    ["blur(roundToNearestPixel(var(--none, var(--a))))", [{ blur: 5 }]],
    ["var(--none, blur(5px))", [{ blur: 5 }]],
    ["var(--none, var(--missing))", []],
  ])("filter: %s", (value, filter) => {
    registerCSS(`${variables} .my-class { filter: ${value}; }`);
    render(<View testID={testID} className="my-class" />);

    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      fontSize: 10,
      filter,
    });
  });
});

// React Native throws on a list or a boolean where it takes one value
test.each([
  "translateX(5px var(--missing))",
  "translateY(var(--list))",
  "translateX(var(--missing, 5px, 6px))",
  "translateX(var(--flag))",
  "scaleX(2 var(--missing))",
  "rotateX(5deg var(--missing))",
])("a transform function takes one value: %s", (value) => {
  registerCSS(`
    .my-class { --list: 1px 2px; --flag: true; transform: ${value}; }
    .other { --list: 0; --flag: 0; }
  `);
  render(<View testID={testID} className="my-class" />);

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    transform: [],
  });
});

describe.each([
  "translateX",
  "translateY",
  "rotateX",
  "rotateY",
  "skewX",
  "skewY",
  "rotateZ",
  "skew",
  "perspective",
])("%s() given an object", (name) => {
  // React Native throws on { rotateX: { translateX: 3 } }
  test.each(["translateX(3px)", "rotate(3deg)", "blur(3px)"])(
    "drops a nested %s",
    (nested) => {
      registerCSS(
        `.fallback { transform: ${name}(var(--none, ${nested})); }
         .variable { --a: ${nested}; transform: ${name}(var(--a)); }
         .both { --a: ${nested}; transform: ${name}(var(--none, var(--a))); }
         .other { --a: 0; }`,
      );
      render(
        <>
          <View testID="fallback" className="fallback" />
          <View testID="variable" className="variable" />
          <View testID="both" className="both" />
        </>,
      );

      for (const id of ["fallback", "variable", "both"]) {
        expect(screen.getByTestId(id).props.style).toStrictEqual({
          transform: [],
        });
      }
    },
  );

  test.each([
    ["an Animated.Value", () => new Animated.Value(1)],
    ["a Reanimated shared value", () => makeMutable(1)],
  ])("keeps %s", (_, create) => {
    const value = create();
    registerCSS(
      `.my-class { transform: ${name}(var(--a)); } .other { --a: 0; }`,
    );
    render(
      <View
        testID={testID}
        className="my-class"
        style={vars({ "--a": value as never })}
      />,
    );

    const { transform } = StyleSheet.flatten<{
      transform?: Record<string, unknown>[];
    }>(screen.getByTestId(testID).props.style as object);
    expect(transform?.[0]?.[name === "skew" ? "skewX" : name]).toBe(value);
  });
});

// React Native requires exactly one property per transform object, and its validator throws otherwise
describe("one property per entry", () => {
  // Chromium 153, Firefox 155 and WebKit 26.6 scale each axis by its own operand
  test.each([
    ["75%", "50%", [{ scaleX: 0.75 }, { scaleY: 0.5 }]],
    ["2", "3", [{ scaleX: 2 }, { scaleY: 3 }]],
  ])(
    "transform: scale(var(--sx), var(--sy)) with %s and %s renders an entry per axis",
    (sx, sy, transform) => {
      expect(
        renderStyle(
          `${decoy} .my-class { --sx: ${sx}; --sy: ${sy}; transform: scale(var(--sx), var(--sy)); }`,
        ),
      ).toStrictEqual({ transform });
    },
  );

  test("transform: scale(var(--sx)) scales both axes by its one operand", () => {
    expect(
      renderStyle(
        `${decoy} .my-class { --sx: 75%; transform: scale(var(--sx)); }`,
      ),
    ).toStrictEqual({ transform: [{ scaleX: 0.75 }, { scaleY: 0.75 }] });
  });

  test("scale: var(--sx) scales both axes by its one value", () => {
    expect(
      renderStyle(`${decoy} .my-class { --sx: 75%; scale: var(--sx); }`),
    ).toStrictEqual({ transform: [{ scaleX: 0.75 }, { scaleY: 0.75 }] });
  });

  // Chromium 153, Firefox 155 and WebKit 26.6 translate a one-operand translate() along x only
  test.each([
    "transform: translate(10px);",
    "--t: 10px; transform: translate(var(--t));",
    "--t: 10px; translate: var(--t);",
  ])("%s translates along x only", (declarations) => {
    expect(renderStyle(`${decoy} .my-class { ${declarations} }`)).toStrictEqual(
      { transform: [{ translateX: 10 }, { translateY: 0 }] },
    );
  });

  // Chromium 153, Firefox 155 and WebKit 26.6 read an operand list a var() supplies whole
  test.each([
    [
      "--offset: 10px 20px; translate: var(--offset);",
      [{ translateX: 10 }, { translateY: 20 }],
    ],
    [
      "--offset: 10px, 20px; transform: translate(var(--offset));",
      [{ translateX: 10 }, { translateY: 20 }],
    ],
    ["--s: 2 3; scale: var(--s);", [{ scaleX: 2 }, { scaleY: 3 }]],
  ] as const)("%s reads both operands", (declarations, transform) => {
    expect(renderStyle(`${decoy} .my-class { ${declarations} }`)).toStrictEqual(
      { transform },
    );
  });

  test("a two-operand translate() renders an entry per axis, beside a sibling", () => {
    expect(
      renderStyle(
        `${decoy} .my-class { --t: 10px; transform: translate(var(--t), var(--t)) rotate(45deg); }`,
      ),
    ).toStrictEqual({
      transform: [{ translateX: 10 }, { translateY: 10 }, { rotate: "45deg" }],
    });
  });

  // React Native refuses a transform entry without a property, so a function the compiler does not convert contributes none
  test.each([
    "transform: scale3d(1, 2, 3);",
    "transform: scaleZ(2);",
    "transform: matrix(1, 0, 0, 1, 0, 0);",
    "transform: translateZ(10px);",
  ])("%s renders no entry", (declaration) => {
    expect(renderStyle(`.my-class { ${declaration} }`)).toStrictEqual({
      transform: [],
    });
  });

  test.each([
    ["translate(10px, 20px)", [{ translateX: 10 }, { translateY: 20 }]],
    ["translate(-50%, -50%)", [{ translateX: "-50%" }, { translateY: "-50%" }]],
  ] as const)("transform: %s renders an entry per axis", (value, transform) => {
    expect(renderStyle(`.my-class { transform: ${value}; }`)).toStrictEqual({
      transform,
    });
  });

  test("a translate() pair in a var() fallback renders an entry per axis", () => {
    expect(
      renderStyle(
        `.my-class { transform: var(--missing, translate(10px, 20px)); }`,
      ),
    ).toStrictEqual({ transform: [{ translateX: 10 }, { translateY: 20 }] });
  });

  test("a function React Native has no form for leaves its neighbour", () => {
    expect(
      renderStyle(
        `.my-class { transform: translateX(10px) scale3d(1, 2, 3); }`,
      ),
    ).toStrictEqual({ transform: [{ translateX: 10 }] });
  });

  test("translateZ() leaves its neighbour", () => {
    expect(
      renderStyle(`.my-class { transform: translateZ(10px) rotate(45deg); }`),
    ).toStrictEqual({ transform: [{ rotate: "45deg" }] });
  });
});

// Chromium 153, Firefox 155 and WebKit 26.6: a function left without a valid argument makes the declaration invalid at computed-value time, so the transform is none (css-variables-1 §3.1)
test.each(
  (
    [
      ["", "scaleX(var(--missing))"],
      ["", "translate(10px, var(--missing))"],
      ["", "rotate(var(--missing))"],
      ["", "scale(2, var(--missing))"],
      ["--offset: 10px 20px; ", "var(--offset)"],
      ["--sx: none; ", "scaleX(var(--sx))"],
      ["--sx: none; ", "scale(var(--sx))"],
      ["--x: none; ", "translateX(var(--x))"],
      ["--x: auto; ", "translateY(var(--x))"],
      ["--x: auto; ", "skewX(var(--x))"],
      ["--x: none; ", "rotateX(var(--x))"],
      ["--t: 1px, 2px, 3px; ", "translate(var(--t))"],
      ["--s: 1, 2, 3; ", "scale(var(--s))"],
      ["--r: 10deg, 20deg; ", "rotate(var(--r))"],
      ["", "rotateZ(var(--missing))"],
      ["--x: 5px; ", "rotateZ(var(--x))"],
      ["", "skew(var(--missing))"],
      ["", "skew(5deg, var(--missing))"],
      ["", "skew(var(--missing), 5deg)"],
      ["--x: 5px; ", "skew(var(--x))"],
      ["--x: 5px; ", "skew(5deg, var(--x))"],
      ["--r: 1deg, 2deg, 3deg; ", "skew(var(--r))"],
      ["--r: 1deg 2deg; ", "skew(var(--r))"],
      ["--r: 2deg; ", "skew(1deg var(--r))"],
      ["", "skew(1deg 2deg)"],
      ["", "skew(1deg, 2deg var(--missing))"],
      ["", "skew(1deg, )"],
      ["", "skew(, 1deg)"],
      ["", "skew(1ch, 2deg)"],
      ["", "rotateZ(1deg, )"],
      ["--x: 100ms; ", "perspective(var(--x))"],
      ["--x: 0ms; ", "rotateZ(var(--x))"],
      ["--x: 0ms; ", "skew(var(--x))"],
      ["--x: 1deg, 0ms; ", "skew(var(--x))"],
      ["--x: 1deg, var(--missing); ", "skew(var(--x))"],
      ["--x: var(--missing), 1deg; ", "skew(var(--x))"],
      // An argument that is empty or can't be read, in a variable or a fallback
      ["--x: 1deg,; ", "skew(var(--x))"],
      ["--x: ,1deg; ", "skew(var(--x))"],
      ["--x: 1deg,,2deg; ", "skew(var(--x))"],
      ["--x: 1deg, 1ch; ", "skew(var(--x))"],
      ["--y: 1deg,; --x: var(--y); ", "skew(var(--x))"],
      ["", "skew(var(--missing, 1deg,))"],
      ["--x: 1deg,; ", "rotateZ(var(--x))"],
      ["--x: 5px,; ", "perspective(var(--x))"],
      // 0 is an angle, 0px isn't
      ["--x: 0px; ", "skew(var(--x))"],
      ["--x: 1deg, 0px; ", "skew(var(--x))"],
      ["--x: 1deg; ", "skew(var(--x), 0px)"],
      ["", "rotateZ(var(--missing, 0px))"],
      ["", "perspective(5px, )"],
      ["", "perspective(var(--missing))"],
      ["--x: 50%; ", "perspective(var(--x))"],
      ["--x: 5deg; ", "perspective(var(--x))"],
      ["--x: foopx; ", "perspective(var(--x))"],
    ] as const
  ).flatMap(([customProperties, transform]) => [
    `${customProperties}transform: ${transform};`,
    `${customProperties}transform: translateX(5px) ${transform};`,
  ]),
)("%s leaves no transform", (declarations) => {
  expect(
    renderStyle(
      `${decoy} .earlier { transform: rotate(10deg); } .my-class { ${declarations} }`,
    ),
  ).toStrictEqual({ transform: [] });
});

// A variable is cached once read, and its missing argument has to be found again
test.each([
  // Invalid as a whole, so nothing reads it
  ["1deg, var(--missing)", {}],
  ["1deg,", { fontFamily: "1deg" }],
])(
  "skew() finds the argument missing from `%s` when another property read it first",
  (value, expected) => {
    registerCSS(
      `.my-class { --x: ${value}; font-family: var(--x); transform: skew(var(--x)); }`,
      { inlineVariables: false },
    );
    render(<View testID={testID} className="my-class" />);

    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      ...expected,
      transform: [],
    });
  },
);

test("skew() takes the fallback of a variable whose calc() misses a value", () => {
  registerCSS(
    `.my-class { --a: calc(1deg * var(--missing)); transform: skew(var(--a, 10deg)); }`,
    { inlineVariables: false },
  );
  render(<View testID={testID} className="my-class" />);

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    transform: [{ skewX: "10deg" }, { skewY: "0deg" }],
  });
});

test.each([
  ["width", "5px", 5],
  ["line-height", "5px", 5],
  ["color", "red", "red"],
])("%s reads `%s,` without the stray comma", (property, value, expected) => {
  registerCSS(`.my-class { --x: ${value},; ${property}: var(--x); }`, {
    inlineVariables: false,
  });
  render(<View testID={testID} className="my-class" />);

  const style = screen.getByTestId(testID).props.style as object;
  expect(Object.values(style)).toStrictEqual([expected]);
});

describe.each([
  ["inlined variables", undefined],
  ["kept variables", false],
] as const)("rotateZ(), skew() and perspective(), %s", (_, inlineVariables) => {
  test.each([
    [
      "--a: 5deg; transform: translateX(5px) rotateZ(var(--a));",
      [{ translateX: 5 }, { rotateZ: "5deg" }],
    ],
    [
      "--a: 0.5turn; transform: rotateZ(calc(var(--a) * -1));",
      [{ rotateZ: "-180deg" }],
    ],
    [
      "--a: 5deg; transform: skew(var(--a));",
      [{ skewX: "5deg" }, { skewY: "0deg" }],
    ],
    [
      "--a: 5deg; transform: skew(var(--a), 100grad);",
      [{ skewX: "5deg" }, { skewY: "90deg" }],
    ],
    [
      "--a: 5deg, 3deg; transform: skew(var(--a));",
      [{ skewX: "5deg" }, { skewY: "3deg" }],
    ],
    ["--p: 9px; transform: perspective(var(--p));", [{ perspective: 9 }]],
    [
      "--p: 9px; transform: perspective(calc(var(--p) * 2));",
      [{ perspective: 18 }],
    ],
    // css-transforms-2: a depth under 1px is drawn as 1px, and React Native throws on 0
    ["--p: 0px; transform: perspective(var(--p));", [{ perspective: 1 }]],
    ["transform: perspective(0);", [{ perspective: 1 }]],
    ["--p: 0.5px; transform: perspective(var(--p));", [{ perspective: 1 }]],
    ["transform: translateX(5px) perspective(none);", [{ translateX: 5 }]],
    [
      "--p: none; transform: translateX(5px) perspective(var(--p));",
      [{ translateX: 5 }],
    ],
  ])("%s", (declarations, transform) => {
    registerCSS(`.my-class { ${declarations} }`, { inlineVariables });
    render(<View testID={testID} className="my-class" />);

    expect(screen.getByTestId(testID).props.style).toStrictEqual({ transform });
  });
});

// Chromium 153, Firefox 155 and WebKit 26.6: a scale or translate longhand left without a value is none, and the transform property beside it stands
test.each([
  "scale: var(--missing);",
  "scale: var(--missing) var(--missing);",
  "translate: var(--missing) var(--missing);",
  "--sx: none; --sy: 2; scale: var(--sx) var(--sy);",
  "scale: unset;",
  "scale: initial;",
  "translate: initial;",
])("%s leaves the transform property's entries", (declarations) => {
  expect(
    renderStyle(
      `${decoy} .earlier { transform: rotate(10deg); } .my-class { ${declarations} }`,
    ),
  ).toStrictEqual({ transform: [{ rotate: "10deg" }] });
});

// Chromium 153, Firefox 155 and WebKit 26.6 cascade each transform property on its own, and compose translate, rotate, scale, then the transform list (css-transforms-2 §6)
test.each([
  [
    ".earlier { translate: 10px 20px; } .my-class { --x: 1px; --y: 2px; translate: var(--x) var(--y); }",
    [{ translateX: 1 }, { translateY: 2 }],
  ],
  [
    ".earlier { --x: 1px; --y: 2px; translate: var(--x) var(--y); } .my-class { translate: 10px 20px; }",
    [{ translateX: 10 }, { translateY: 20 }],
  ],
  [
    ".earlier { scale: 2; } .my-class { scale: 3; }",
    [{ scaleX: 3 }, { scaleY: 3 }],
  ],
  [
    ".earlier { transform: rotate(10deg); } .my-class { rotate: 20deg; }",
    [{ rotateZ: "20deg" }, { rotate: "10deg" }],
  ],
  [
    ".earlier { translate: 10px 20px; } .my-class { --t: 5px; transform: translateX(var(--t)); }",
    [{ translateX: 10 }, { translateY: 20 }, { translateX: 5 }],
  ],
  [
    ".earlier { --t: 5px; transform: translateX(var(--t)); } .my-class { translate: 10px 20px; }",
    [{ translateX: 10 }, { translateY: 20 }, { translateX: 5 }],
  ],
  [
    ".my-class { translate: 10px 20px; rotate: 30deg; scale: 2; transform: translateX(5px); }",
    [
      { translateX: 10 },
      { translateY: 20 },
      { rotateZ: "30deg" },
      { scaleX: 2 },
      { scaleY: 2 },
      { translateX: 5 },
    ],
  ],
  [
    ".earlier { translate: 10px 20px !important; } .my-class { translate: 1px 2px; }",
    [{ translateX: 10 }, { translateY: 20 }],
  ],
  [
    ".earlier { transform: rotate(10deg) !important; } .my-class { translate: 1px 2px; }",
    [{ translateX: 1 }, { translateY: 2 }, { rotate: "10deg" }],
  ],
] as const)("%s composes in CSS order", (css, transform) => {
  expect(renderStyle(`${decoy} ${css}`)).toStrictEqual({ transform });
});

// A unit React Native has no equivalent for leaves the declaration invalid there, and an invalid declaration is ignored (CSS 2.2 §4.2)
test.each([
  [
    ".earlier { translate: 5px 6px; } .my-class { translate: 10px 1cap; }",
    [{ translateX: 5 }, { translateY: 6 }],
  ],
  [
    ".earlier { transform: rotate(5deg); } .my-class { translate: 10px 1cap; }",
    [{ rotate: "5deg" }],
  ],
  [
    ".earlier { transform: rotate(5deg); } .my-class { transform: translate(10px, 1cap); }",
    [{ rotate: "5deg" }],
  ],
] as const)(
  "%s ignores the declaration it cannot convert",
  (css, transform) => {
    expect(renderStyle(css)).toStrictEqual({ transform });
  },
);

// Chromium 153, Firefox 155 and WebKit 26.6 resolve an em length against the element's font size, whichever rule sets it (css-values-4 §6.1.1)
test.each([
  [
    ".earlier { translate: 1em 5px; } .my-class { font-size: 20px; }",
    [{ translateX: 20 }, { translateY: 5 }],
  ],
  [
    ".earlier { transform: translateX(1em); } .my-class { font-size: 20px; }",
    [{ translateX: 20 }],
  ],
] as const)(
  "%s resolves em against the element's font size",
  (css, transform) => {
    expect(renderStyle(css)).toStrictEqual({ fontSize: 20, transform });
  },
);

// Chromium 153, Firefox 155 and WebKit 26.6 rotate about the axis a keyword or a vector along one axis names
test.each([
  ["rotate: 0 0 2 45deg;", [{ rotateZ: "45deg" }]],
  ["rotate: x 45deg;", [{ rotateX: "45deg" }]],
  ["rotate: 45deg y;", [{ rotateY: "45deg" }]],
  ["--r: 20deg; rotate: var(--r);", [{ rotate: "20deg" }]],
] as const)("%s rotates about the axis it names", (declarations, transform) => {
  expect(
    renderStyle(
      `${decoy} .earlier { rotate: 10deg; } .my-class { ${declarations} }`,
    ),
  ).toStrictEqual({ transform });
});

// Chromium 153, Firefox 155 and WebKit 26.6 read the third value of translate and scale as its z, which React Native has no axis for
test.each([
  ["translate: 10px 20px 30px;", [{ translateX: 10 }, { translateY: 20 }]],
  [
    "--t: 10px 20px 30px; translate: var(--t);",
    [{ translateX: 10 }, { translateY: 20 }],
  ],
  [
    "--t: 20px 30px; translate: 10px var(--t);",
    [{ translateX: 10 }, { translateY: 20 }],
  ],
  ["scale: 2 3 4;", [{ scaleX: 2 }, { scaleY: 3 }]],
  ["--s: 2 3 4; scale: var(--s);", [{ scaleX: 2 }, { scaleY: 3 }]],
  ["--s: 3 4; scale: 2 var(--s);", [{ scaleX: 2 }, { scaleY: 3 }]],
] as const)("%s renders its x and y", (declarations, transform) => {
  expect(
    renderStyle(
      `${decoy} .earlier { translate: 1px 2px; scale: 5; } .my-class { translate: none; scale: none; ${declarations} }`,
    ),
  ).toStrictEqual({
    transform: [
      ...(declarations.includes("translate")
        ? transform
        : [{ translateX: 0 }, { translateY: 0 }]),
      ...(declarations.includes("scale")
        ? transform
        : [{ scaleX: 1 }, { scaleY: 1 }]),
    ],
  });
});

// Chromium 153, Firefox 155 and WebKit 26.6: a value the property's grammar does not take is invalid at computed-value time, so the property is none (css-variables-1 §3.1)
test.each([
  "--r: x y 45deg; rotate: var(--r);",
  "--r: 0 45deg 0 1; rotate: var(--r);",
  "--t: 10px 20px 30%; translate: var(--t);",
  "--t: 1px 2px 3px 4px; translate: var(--t);",
  "--s: 2 3 4 5; scale: var(--s);",
  "--s: 2 3 red; scale: var(--s);",
  "--s: none 2; scale: var(--s);",
])("%s leaves the property none", (declarations) => {
  expect(
    renderStyle(
      `${decoy} .earlier { translate: 1px 2px; rotate: 10deg; scale: 5; transform: translateX(5px); } .my-class { ${declarations} }`,
    ),
  ).toStrictEqual({
    transform: [
      ...(declarations.includes("translate:")
        ? []
        : [{ translateX: 1 }, { translateY: 2 }]),
      ...(declarations.includes("rotate:") ? [] : [{ rotateZ: "10deg" }]),
      ...(declarations.includes("scale:")
        ? []
        : [{ scaleX: 5 }, { scaleY: 5 }]),
      { translateX: 5 },
    ],
  });
});

// React Native's rotate keys turn only about an axis, so a substituted rotate about a vector off every axis is none
test("--r: 1 1 0 45deg; rotate: var(--r); rotates by none", () => {
  expect(
    renderStyle(
      `${decoy} .earlier { rotate: 10deg; } .my-class { --r: 1 1 0 45deg; rotate: var(--r); }`,
    ),
  ).toStrictEqual({});
});
