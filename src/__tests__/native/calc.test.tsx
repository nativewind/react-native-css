import { render, screen } from "@testing-library/react-native";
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
        --second: 1s;
        transform: rotate(${value.replace("1s", "var(--second)")});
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
  ])("an invalid angle is dropped: %s", (value) => {
    expect(renderDeclaration(`transform: rotate(${value})`)).toStrictEqual({
      transform: [],
    });
  });
});

// React Native throws on a plain number in a rotate or a skew
test.each([
  "transform: rotate(calc(var(--number) * 1))",
  "transform: rotate(calc(var(--time) / var(--second)))",
  "transform: rotateX(calc(var(--time) / var(--second)))",
  "transform: skewX(calc(var(--number) * 1))",
  "rotate: calc(var(--number) * 1)",
])("a plain number is no angle: %s", (declaration) => {
  for (const inlineVariables of [undefined, false] as const) {
    registerCSS(
      `.my-class { --number: 2; --time: 2s; --second: 1s; ${declaration}; }`,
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
