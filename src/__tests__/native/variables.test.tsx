import {
  memo,
  use,
  useEffect,
  type ComponentProps,
  type ComponentType,
} from "react";
import { View as RNView, type ViewProps } from "react-native";

import { act, render, screen } from "@testing-library/react-native";
import { colorScheme, styled, vars } from "react-native-css";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";
// `react-native-css` is the web surface to TypeScript, so the native
// `VariableContextProvider` signature is reached through `/native`.
import { VariableContextProvider } from "react-native-css/native";
import { VariableContext } from "react-native-css/native-internal";

test("inline variable", () => {
  registerCSS(`.my-class { width: var(--my-var); --my-var: 10px; }`);

  render(<View testID={testID} className="my-class" />);
  const component = screen.getByTestId(testID);

  expect(component.type).toBe("View");
  expect(component.props).toStrictEqual({
    children: undefined,
    style: { width: 10 },
    testID,
  });
});

test("combined inline variables", () => {
  registerCSS(`
    .my-class-1 { width: var(--my-var); }
    .my-class-2 { --my-var: 10px; }
    .my-class-3 { --my-var: 20px; }
  `);

  // Test with my-class-2
  render(<View testID={testID} className="my-class-1 my-class-2" />);
  let component = screen.getByTestId(testID);

  expect(component.type).toBe("View");
  expect(component.props).toStrictEqual({
    children: undefined,
    style: { width: 10 },
    testID,
  });

  // Test with my-class-3
  render(<View testID={testID} className="my-class-1 my-class-3" />);
  component = screen.getByTestId(testID);

  expect(component.type).toBe("View");
  expect(component.props).toStrictEqual({
    children: undefined,
    style: { width: 20 },
    testID,
  });
});

test("inherit variables", () => {
  registerCSS(`
    .my-class-1 { width: var(--my-var); }
    .my-class-2 { --my-var: 10px; }
    .my-class-3 { --my-var: 20px; }
  `);

  const effect = jest.fn();
  const Child = (props: ViewProps & { className?: string }) => {
    useEffect(effect);
    return <View {...props} />;
  };

  styled(Child, {
    className: "style",
  });

  const { getByTestId } = render(
    <View testID="a" className="my-class-2">
      <Child testID="b" className="my-class-1" />
    </View>,
  );

  const a = getByTestId("a");
  let b = getByTestId("b");

  expect(a.props.style).toStrictEqual(undefined);
  expect(b.props.style).toStrictEqual({ width: 10 });
  expect(effect).toHaveBeenCalledTimes(1);

  screen.rerender(
    <View testID="a" className="my-class-3">
      <View testID="b" className="my-class-1" />
    </View>,
  );

  b = getByTestId("b");

  // expect(B.mock).toHaveBeenCalledTimes(2);
  expect(a.props.style).toStrictEqual(undefined);
  expect(b.props.style).toStrictEqual({ width: 20 });
});

test("inherit variables - memo", () => {
  const effect = jest.fn();
  const Child = memo((props: ViewProps & { className?: string }) => {
    useEffect(effect);
    return <View {...props} />;
  });

  registerCSS(`
    .my-class-1 { width: var(--my-var); }
    .my-class-2 { --my-var: 10px; }
    .my-class-3 { --my-var: 20px; }
  `);

  const { getByTestId } = render(
    <View testID="a" className="my-class-2">
      <Child testID="b" className="my-class-1" />
    </View>,
  );

  const a = getByTestId("a");
  let b = getByTestId("b");

  expect(a.props.style).toStrictEqual(undefined);
  expect(b.props.style).toStrictEqual({ width: 10 });

  screen.rerender(
    <View testID="a" className="my-class-3">
      <Child testID="b" className="my-class-1" />
    </View>,
  );

  b = getByTestId("b");

  expect(a.props.style).toStrictEqual(undefined);
  expect(b.props.style).toStrictEqual({ width: 20 });

  expect(effect).toHaveBeenCalledTimes(1);
});

test(":root variables", () => {
  registerCSS(`
    :root { --my-var: red; }
    .my-class { color: var(--my-var); }
  `);

  const component = render(
    <View testID={testID} className="my-class" />,
  ).getByTestId(testID);

  expect(component.props.style).toStrictEqual({ color: "#f00" });
});

test("can apply and set new variables", () => {
  registerCSS(`
    :root { --my-var: red; }
    .my-class { color: var(--my-var); --another-var: green; }
    .another-class { color: var(--another-var); }
  `);

  const testIDs = {
    one: "one",
    two: "two",
    three: "three",
  };

  render(
    <View testID={testIDs.one} className="my-class">
      <View testID={testIDs.two} className="my-class" />
      <View testID={testIDs.three} className="another-class" />
    </View>,
  );

  expect(screen.getByTestId(testIDs.one).props.style).toStrictEqual({
    color: "#f00",
  });
  expect(screen.getByTestId(testIDs.two).props.style).toStrictEqual({
    color: "#f00",
  });
  // `.another-class` inherits `--another-var` from `.my-class` at runtime, which carries the name as written
  expect(screen.getByTestId(testIDs.three).props.style).toStrictEqual({
    color: "green",
  });
});

test("variables will be inherited", () => {
  registerCSS(`
    :root { --my-var: red; }
    .green { --var-2: green; }
    .blue { --var-3: blue; }
    .color { color: var(--var-2); }
  `);

  const testIDs = {
    one: "one",
    two: "two",
    three: "three",
  };

  render(
    <View testID={testIDs.one} className="green">
      <View testID={testIDs.two} className="blue">
        <View testID={testIDs.three} className="color" />
      </View>
    </View>,
  );

  // Inherited from `.green` at runtime, which carries the name as written
  expect(screen.getByTestId(testIDs.three).props.style).toStrictEqual({
    color: "green",
  });
});

test("useUnsafeVariable", () => {
  registerCSS(`
    :root { --my-var: red; }
    .test { color: var(--my-var); }
  `);

  render(<View testID={testID} className="test" />);
  const component = screen.getByTestId(testID);

  expect(component.props.style).toStrictEqual({ color: "#f00" });
});

test("ratio values", () => {
  registerCSS(`
    :root { --my-var: 16 / 9; }
    .test { aspect-ratio: var(--my-var); }
  `);

  render(<View testID={testID} className="test" />);
  const component = screen.getByTestId(testID);

  expect(component.props.style).toStrictEqual({ aspectRatio: "16/9" });
});

test("VariableContextProvider", () => {
  registerCSS(`
    .test { color: var(--my-var); }
  `);

  render(
    <VariableContextProvider value={{ "--my-var": "red" }}>
      <View testID={testID} className="test" />
    </VariableContextProvider>,
  );

  const component = screen.getByTestId(testID);
  expect(component.props.style).toStrictEqual({ color: "red" });
});

test("VariableContextProvider later provides a :root variable", () => {
  registerCSS(
    `
    :root { --my-var: red; }
    .test { color: var(--my-var); }
  `,
    { inlineVariables: false },
  );

  const child = <View testID={testID} className="test" />;

  const { rerender } = render(
    <VariableContextProvider value={{}}>{child}</VariableContextProvider>,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "red",
  });

  rerender(
    <VariableContextProvider value={{ "--my-var": "blue" }}>
      {child}
    </VariableContextProvider>,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "blue",
  });
});

test("VariableContextProvider later provides a variable with a fallback", () => {
  registerCSS(`.test { color: var(--my-var, red); }`);

  const child = <View testID={testID} className="test" />;

  const { rerender } = render(
    <VariableContextProvider value={{}}>{child}</VariableContextProvider>,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "red",
  });

  rerender(
    <VariableContextProvider value={{ "--my-var": "blue" }}>
      {child}
    </VariableContextProvider>,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "blue",
  });
});

test("VariableContextProvider absent -> present -> cleared -> present lifecycle and unrelated updates", () => {
  registerCSS(`.test { color: var(--my-var, red); }`);

  const child = <View testID={testID} className="test" />;
  const { rerender } = render(
    <VariableContextProvider value={{}}>{child}</VariableContextProvider>,
  );

  const initialStyle = screen.getByTestId(testID).props.style;
  expect(initialStyle).toStrictEqual({ color: "red" });

  rerender(
    <VariableContextProvider value={{ "--other": "green" }}>
      {child}
    </VariableContextProvider>,
  );
  expect(screen.getByTestId(testID).props.style).toBe(initialStyle);

  rerender(
    <VariableContextProvider value={{ "--my-var": "blue" }}>
      {child}
    </VariableContextProvider>,
  );
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "blue",
  });

  rerender(
    <VariableContextProvider value={{ "--my-var": undefined }}>
      {child}
    </VariableContextProvider>,
  );
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "red",
  });

  rerender(
    <VariableContextProvider value={{ "--my-var": "purple" }}>
      {child}
    </VariableContextProvider>,
  );
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "purple",
  });
});

test("VariableContextProvider later provides variables in a nested fallback chain", () => {
  registerCSS(`.test { color: var(--a, var(--b, red)); }`);

  const child = <View testID={testID} className="test" />;
  const { rerender } = render(
    <VariableContextProvider value={{}}>{child}</VariableContextProvider>,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "red",
  });

  rerender(
    <VariableContextProvider value={{ "--b": "green" }}>
      {child}
    </VariableContextProvider>,
  );
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "green",
  });

  rerender(
    <VariableContextProvider value={{ "--a": "blue", "--b": "green" }}>
      {child}
    </VariableContextProvider>,
  );
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "blue",
  });
});

test("VariableContextProvider later providing a variable does not override own, initial, or universal declarations", () => {
  registerCSS(`
    * { --uni: orange; }
    .self { --own: green; color: var(--own); }
    .other-own { --own: yellow; }
    .init { --ini: initial; color: var(--ini, red); }
    .other-ini { --ini: purple; }
    .uni { color: var(--uni); }
    .other-uni { --uni: purple; }
  `);

  const children = (
    <>
      <View testID="self" className="self" />
      <View testID="init" className="init" />
      <View testID="uni" className="uni" />
    </>
  );

  const { rerender } = render(
    <VariableContextProvider value={{}}>{children}</VariableContextProvider>,
  );

  const beforeSelf = screen.getByTestId("self").props.style;
  const beforeInit = screen.getByTestId("init").props.style;
  const beforeUni = screen.getByTestId("uni").props.style;
  expect(beforeSelf).toStrictEqual({ color: "green" });
  expect(beforeInit).toStrictEqual({ color: "red" });
  expect(beforeUni).toStrictEqual({ color: "orange" });

  rerender(
    <VariableContextProvider
      value={{ "--own": "blue", "--ini": "blue", "--uni": "blue" }}
    >
      {children}
    </VariableContextProvider>,
  );

  expect(screen.getByTestId("self").props.style).toBe(beforeSelf);
  expect(screen.getByTestId("init").props.style).toBe(beforeInit);
  expect(screen.getByTestId("uni").props.style).toBe(beforeUni);
});

test("keyframes referencing a var() do not loop on rerender under VariableContextProvider", () => {
  registerCSS(`
    @keyframes fade {
      from { background-color: var(--bg, green); }
      to { background-color: red; }
    }
    .anim { animation: fade 1s; }
  `);

  const { rerender } = render(
    <VariableContextProvider value={{ "--bg": "blue" }}>
      <View testID={testID} className="anim" accessibilityLabel="a" />
    </VariableContextProvider>,
  );

  rerender(
    <VariableContextProvider value={{ "--bg": "blue" }}>
      <View testID={testID} className="anim" accessibilityLabel="b" />
    </VariableContextProvider>,
  );

  expect(screen.getByTestId(testID)).toBeTruthy();
});

test("multi-layer background-image referencing a var() does not loop on rerender under VariableContextProvider", () => {
  registerCSS(
    `.grad { background-image: linear-gradient(var(--c, yellow), red), linear-gradient(blue, green); }`,
  );

  const { rerender } = render(
    <VariableContextProvider value={{ "--c": "purple" }}>
      <View testID={testID} className="grad" accessibilityLabel="a" />
    </VariableContextProvider>,
  );

  rerender(
    <VariableContextProvider value={{ "--c": "purple" }}>
      <View testID={testID} className="grad" accessibilityLabel="b" />
    </VariableContextProvider>,
  );

  expect(screen.getByTestId(testID)).toBeTruthy();
});

test("VariableContextProvider ignores an undefined value", () => {
  // Two definitions, so the compiler cannot inline `--my-var` and the value is
  // read at runtime. A single definition is folded into the declaration and
  // never reaches the variable record this test is about.
  registerCSS(`
    .other { --my-var: blue; }
    .other-2 { --my-var: purple; }
    .test { color: var(--my-var); }
  `);

  render(
    <VariableContextProvider value={{ "--my-var": "red" }}>
      <VariableContextProvider value={{ "--my-var": undefined }}>
        <View testID={testID} className="test" />
      </VariableContextProvider>
    </VariableContextProvider>,
  );

  const component = screen.getByTestId(testID);
  expect(component.props.style).toStrictEqual({ color: "red" });
});

test("VariableContextProvider with an undefined value falls through to :root", () => {
  registerCSS(`
    :root { --my-var: green; }
    .other { --my-var: blue; }
    .test { color: var(--my-var); }
  `);

  render(
    <VariableContextProvider value={{ "--my-var": undefined }}>
      <View testID={testID} className="test" />
    </VariableContextProvider>,
  );

  const component = screen.getByTestId(testID);
  expect(component.props.style).toStrictEqual({ color: "green" });
});

test("VariableContextProvider with an undefined value leaves the var() fallback reachable", () => {
  // Nothing sets `--my-var` on the ancestor chain, so the fallback is the only
  // value `.test` can reach.
  registerCSS(`
    .other { --my-var: blue; }
    .other-2 { --my-var: purple; }
    .test { color: var(--my-var, green); }
  `);

  render(
    <VariableContextProvider value={{ "--my-var": undefined }}>
      <View testID={testID} className="test" />
    </VariableContextProvider>,
  );

  const component = screen.getByTestId(testID);
  expect(component.props.style).toStrictEqual({ color: "green" });
});

test("VariableContextProvider clears a variable with initial", () => {
  registerCSS(`
    :root { --my-var: green; }
    .other { --my-var: blue; }
    .test { color: var(--my-var); }
  `);

  render(
    <VariableContextProvider value={{ "--my-var": "red" }}>
      <VariableContextProvider value={{ "--my-var": "initial" }}>
        <View testID={testID} className="test" />
      </VariableContextProvider>
    </VariableContextProvider>,
  );

  const component = screen.getByTestId(testID);
  expect(component.props.style).toStrictEqual({});
});

// css-cascade-5 §7.3: custom properties inherit, so these take the parent's value
const inheritingKeywords = [
  "unset",
  "inherit",
  "revert",
  "revert-layer",
  "INHERIT",
];

describe.each([
  ["VariableContextProvider", "provider"],
  ["vars()", "vars"],
] as const)("%s with a CSS-wide keyword", (_, source) => {
  function Variables({
    value,
    children,
  }: {
    value: Record<`--${string}`, string>;
    children: React.ReactNode;
  }) {
    return source === "provider" ? (
      <VariableContextProvider value={value}>
        {children}
      </VariableContextProvider>
    ) : (
      <View style={vars(value)}>{children}</View>
    );
  }

  test.each([
    ...inheritingKeywords.map((keyword): [string, string] => [keyword, "red"]),
    ["initial", "green"],
  ])("%s with a fallback gives %s", (keyword, expected) => {
    registerCSS(`
      .other { --my-var: blue; }
      .other-2 { --my-var: purple; }
      .test { color: var(--my-var, green); }
    `);

    render(
      <Variables value={{ "--my-var": "red" }}>
        <Variables value={{ "--my-var": keyword }}>
          <View testID={testID} className="test" />
        </Variables>
      </Variables>,
    );

    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      color: expected,
    });
  });

  test.each([
    ...inheritingKeywords.map((keyword): [string, object] => [
      keyword,
      { color: "red" },
    ]),
    ["initial", {}],
  ])("%s without a fallback gives %o", (keyword, expected) => {
    registerCSS(`
      :root { --my-var: green; }
      .other { --my-var: blue; }
      .test { color: var(--my-var); }
    `);

    render(
      <Variables value={{ "--my-var": "red" }}>
        <Variables value={{ "--my-var": keyword }}>
          <View testID={testID} className="test" />
        </Variables>
      </Variables>,
    );

    expect(screen.getByTestId(testID).props.style).toStrictEqual(expected);
  });
});

test("vars() initial on the element hides its own declaration", () => {
  registerCSS(`
    .other { --my-var: purple; }
    .test { --my-var: blue; color: var(--my-var, green); }
  `);

  render(
    <View
      testID={testID}
      className="test"
      style={vars({ "--my-var": "initial" })}
    />,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "green",
  });
});

test("variable overriding with classes", () => {
  registerCSS(`
  :root {
   --tier-red-500: red;
   --tier-red-700: red;

   --tier-blue-500: blue;
   --tier-blue-700: blue;
  }

  .tier-red {
    --tier-500: var(--tier-red-500);
    --tier-700: var(--tier-red-700);
  }

  .test {
    color: var(--tier-500)
  }
`);

  render(
    <View className="tier-red">
      <View testID={testID} className="test" />
    </View>,
  );

  const component = screen.getByTestId(testID);
  // `.test` inherits `--tier-500` from `.tier-red`, whose value the `:root` tier folded into
  expect(component.props.style).toStrictEqual({ color: "red" });
});

// css-variables-1 §2.2: a custom property set to `initial` is a declaration of the guaranteed-invalid value, or of a registered initial value, so it hides an earlier rule's value and its parent's
describe.each([
  ["inlined", {}],
  ["kept", { inlineVariables: false }],
] as const)(
  "a custom property set to initial, with variables %s",
  (_mode, options) => {
    test.each([
      [
        "an earlier rule",
        ".red { --x: red; } .clear { --x: initial; } .reader { color: var(--x, green); }",
        "red clear reader",
        undefined,
        { color: "green" },
      ],
      [
        "a later rule, with !important",
        ".clear { --x: initial !important; } .red { --x: red; } .reader { color: var(--x, green); }",
        "red clear reader",
        undefined,
        { color: "green" },
      ],
      [
        "an earlier rule, inside @media",
        ".red { --x: red; } .clear { @media (min-width: 1px) { --x: initial; } } .reader { color: var(--x, green); }",
        "red clear reader",
        undefined,
        { color: "green" },
      ],
      [
        "its parent's value",
        ".red { --x: red; } .clear { --x: initial; } .reader { color: var(--x, green); }",
        "clear reader",
        "red",
        { color: "green" },
      ],
      [
        "an earlier rule, leaving a registered initial value",
        "@property --x { syntax: '<color>'; inherits: false; initial-value: blue; } .red { --x: red; } .clear { --x: initial; } .reader { color: var(--x, green); }",
        "red clear reader",
        undefined,
        { color: "#00f" },
      ],
    ])("overrides %s", (_overrides, css, className, parentClassName, style) => {
      registerCSS(css, options);

      render(
        <View className={parentClassName}>
          <View testID={testID} className={className} />
        </View>,
      );

      expect(screen.getByTestId(testID).props.style).toStrictEqual(style);
    });

    test("is overridden by a later rule", () => {
      registerCSS(
        ".clear { --x: initial; } .red { --x: red; } .reader { color: var(--x, green); }",
        options,
      );

      render(<View testID={testID} className="red clear reader" />);

      expect(screen.getByTestId(testID).props.style).toStrictEqual({
        color: "red",
      });
    });
  },
);
test("a custom property declared as auto keeps its value", () => {
  // Two definitions, so the compiler cannot inline `--my-var`.
  registerCSS(`
    .auto { --my-var: auto; }
    .fixed { --my-var: 10px; }
    .test { width: var(--my-var, 5px); }
  `);

  render(<View testID={testID} className="test auto" />);

  const component = screen.getByTestId(testID);
  expect(component.props.style).toStrictEqual({ width: "auto" });
});

test.each(["unset", "inherit"])(
  "vars() %s on the element takes the parent's value over its own declaration",
  (keyword) => {
    registerCSS(`
      .parent { --my-var: red; }
      .other { --my-var: purple; }
      .test { --my-var: blue; color: var(--my-var, green); }
    `);

    render(
      <View className="parent">
        <View
          testID={testID}
          className="test"
          style={vars({ "--my-var": keyword })}
        />
      </View>,
    );

    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      color: "red",
    });
  },
);

const publisherCSS = `
  .red { --outer: red } .green { --outer: green }
  .own { --own: 1 } .other { --other: 2 }
  .derived { --derived: var(--outer) }
  .leaf { color: var(--outer); z-index: var(--own, 0) }
  .leaf-derived { color: var(--derived) }
`;

test.each([
  ["class", "own", "leaf"],
  ["class", "derived", "leaf-derived"],
  ["vars()", "own", "leaf"],
  ["vars()", "derived", "leaf-derived"],
])(
  "an ancestor's changed %s variable passes through a .%s element",
  (ancestor, middle, leaf) => {
    registerCSS(publisherCSS);

    const app = (color: "red" | "green") => (
      <View
        {...(ancestor === "class"
          ? { className: color }
          : { style: vars({ "--outer": color }) })}
      >
        <View className={middle}>
          <View testID={testID} className={leaf} />
        </View>
      </View>
    );
    const color = (): unknown => screen.getByTestId(testID).props.style.color;

    const { rerender } = render(app("red"));
    expect(color()).toBe("red");

    rerender(app("green"));
    expect(color()).toBe("green");

    rerender(app("red"));
    expect(color()).toBe("red");
  },
);

test("a changed variable passes through several publishing elements", () => {
  registerCSS(publisherCSS);

  const app = (color: string) => (
    <View style={vars({ "--outer": color })}>
      <View className="own">
        <View className="other">
          <View style={vars({ "--inline": 1 })}>
            <View testID={testID} className="leaf" />
          </View>
        </View>
      </View>
    </View>
  );
  const style = (): unknown => screen.getByTestId(testID).props.style;

  const { rerender } = render(app("red"));
  expect(style()).toStrictEqual({ color: "red", zIndex: 1 });

  rerender(app("blue"));
  expect(style()).toStrictEqual({ color: "blue", zIndex: 1 });
});

test("a publishing element only publishes a new value when what it inherits or declares changes", () => {
  registerCSS(publisherCSS);

  const published: unknown[] = [];
  function Probe() {
    published.push(use(VariableContext));
    return null;
  }
  // A new element each time, so the probe renders even when the context is unchanged
  const app = (outer: string, id: string) => (
    <View className={outer}>
      <View className="own" testID={id}>
        <Probe />
      </View>
    </View>
  );

  const { rerender } = render(app("red", "a"));
  rerender(app("red", "b"));
  expect(published.at(-1)).toBe(published[0]);

  rerender(app("green", "b"));
  const changed = published.at(-1);
  expect(changed).not.toBe(published[0]);

  rerender(app("green", "c"));
  expect(published.at(-1)).toBe(changed);
});

// `:active` keeps the element off the cached className plan
test.each(["mid", "mid pressable"])(
  "a publishing .%s reads the current variables when its own value later changes",
  (className) => {
    registerCSS(`
    .pressable:active { opacity: 0.5 }
    :root { --pick: var(--light) }
    @media (prefers-color-scheme: dark) { :root { --pick: var(--dark) } }
    .mid { --own: 1; color: var(--pick) }
  `);
    act(() => {
      colorScheme.set("light");
    });

    const app = (dark: string) => (
      <View style={vars({ "--light": "red", "--dark": dark })}>
        <View testID={testID} className={className} />
      </View>
    );
    const color = (): unknown => screen.getByTestId(testID).props.style.color;

    const { rerender } = render(app("blue"));
    expect(color()).toBe("red");

    // Not read in the light scheme
    rerender(app("green"));
    act(() => {
      colorScheme.set("dark");
    });
    expect(color()).toBe("green");
    act(() => {
      colorScheme.set("light");
    });
  },
);

const TwoClasses = styled(RNView, {
  className: "style",
  extraClassName: "extraStyle",
} as never) as ComponentType<
  ViewProps & { className?: string; extraClassName?: string }
>;

test.each<[string, (value: string) => ComponentProps<typeof TwoClasses>]>([
  ["class", (value) => ({ className: `own ${value}` })],
  ["attribute", (value) => ({ "className": "own", "aria-label": value })],
  ["second class", (value) => ({ className: "own", extraClassName: value })],
])(
  "a publishing element whose %s changes as an ancestor returns to earlier variables",
  (_, middleProps) => {
    registerCSS(`
      ${publisherCSS}
      .own[aria-label="special"] { opacity: 0.5 }
    `);

    const app = (color: "red" | "green", value: string) => (
      <View className={color}>
        <TwoClasses {...middleProps(value)}>
          <View testID={testID} className="leaf" />
        </TwoClasses>
      </View>
    );
    const color = (): unknown => screen.getByTestId(testID).props.style.color;

    // A class used twice is cached, and then publishes the same object each time
    render(app("red", "a")).unmount();
    render(app("red", "a")).unmount();

    const { rerender } = render(app("red", "a"));
    rerender(app("green", "a"));
    expect(color()).toBe("green");

    rerender(app("red", "b"));
    expect(color()).toBe("red");
  },
);

test("an ancestor's changed variable doesn't warn that a publishing element added or removed one", () => {
  registerCSS(publisherCSS);
  const log = jest.spyOn(console, "log").mockImplementation(() => undefined);

  const style = vars({ "--inline": 1 });
  const app = (color: string) => (
    <VariableContextProvider value={{ "--outer": color }}>
      <View style={style}>
        <TwoClasses extraClassName="own">
          <View testID={testID} className="leaf" />
        </TwoClasses>
      </View>
    </VariableContextProvider>
  );

  const { rerender } = render(app("red"));
  rerender(app("green"));

  expect(screen.getByTestId(testID).props.style.color).toBe("green");
  expect(log).not.toHaveBeenCalled();
  log.mockRestore();
});

// An element's own declaration that has no value hides what it would otherwise read
describe.each([
  ["inlined", {}],
  ["kept", { inlineVariables: false }],
] as const)("an own var() without a value, variables %s", (_, options) => {
  // Declared twice, so the variable is not folded into the declaration that reads it
  const own = `
    .self { --outer: var(--nope); width: var(--outer, 9px) }
    .other { --outer: 1px }
  `;

  const renderNested = (css: string): unknown => {
    registerCSS(css, options);
    render(
      <View className="anc">
        <View testID={testID} className="self" />
      </View>,
    );
    return screen.getByTestId(testID).props.style;
  };

  test.each([
    ["an ancestor's value", `.anc { --outer: 50px }`],
    [":root", `:root { --outer: 30px }`],
    ["a * rule", `* { --outer: 30px }`],
  ])("hides %s", (_, css) => {
    expect(renderNested(`${css} ${own}`)).toStrictEqual({ width: 9 });
  });

  test("leaves no value without a fallback", () => {
    expect(
      renderNested(`
        .anc { --outer: 50px }
        .self { --outer: var(--nope); width: var(--outer) }
      `),
    ).toStrictEqual({});
  });

  // It behaves as `unset` on a property with a typed syntax
  test.each([
    ["the ancestor's value", true, `.anc { --outer: 50px }`, 50],
    ["the initial value", true, ``, 20],
    ["the initial value when it does not inherit", false, ``, 20],
  ])("gives a typed property %s", (_, inherits, css, width) => {
    expect(
      renderNested(`
        @property --outer { syntax: "<length>"; inherits: ${inherits}; initial-value: 20px }
        ${css} ${own}
      `),
    ).toStrictEqual({ width });
  });

  // font-size and color inherit when they are invalid, so em and currentcolor still read the ancestor's
  test("leaves the inherited font size and color", () => {
    expect(
      renderNested(`
        .anc { font-size: 20px; color: red }
        .self { font-size: var(--nope); color: var(--nope); width: 2em; border-color: currentcolor }
        .other { font-size: 10px; color: blue }
      `),
    ).toStrictEqual({ width: 40, borderColor: "#f00" });
  });

  test("vars() set to undefined declares nothing", () => {
    registerCSS(
      `.anc { --outer: 50px } .self { width: var(--outer, 9px) }`,
      options,
    );
    render(
      <View className="anc">
        <View
          testID={testID}
          className="self"
          style={vars({ "--outer": undefined })}
        />
      </View>,
    );

    expect(screen.getByTestId(testID).props.style).toStrictEqual({ width: 50 });
  });

  test("follows an ancestor that later provides what the own value reads", () => {
    registerCSS(
      `.anc { --outer: 50px } .provides { --nope: 70px } ${own}`,
      options,
    );
    const app = (className: string) => (
      <View className={className}>
        <View testID={testID} className="self" />
      </View>
    );
    const style = (): unknown => screen.getByTestId(testID).props.style;

    const { rerender } = render(app("anc"));
    expect(style()).toStrictEqual({ width: 9 });

    rerender(app("anc provides"));
    expect(style()).toStrictEqual({ width: 70 });

    rerender(app("anc"));
    expect(style()).toStrictEqual({ width: 9 });
  });
});
