import { render, screen } from "@testing-library/react-native";
import type { StyleDescriptor } from "react-native-css/compiler";
import { View } from "react-native-css/components/View";
import { registerCSS } from "react-native-css/jest";
import { VAR_SYMBOL, type Getter } from "react-native-css/native/reactivity";
import { resolveValue } from "react-native-css/native/styles/resolve";
import { substituteOwnReferences } from "react-native-css/native/styles/variables";

// Current CSS substitution rules ignore unused fallback cycles.
// https://github.com/w3c/csswg-drafts/issues/11500
test.each([
  ["self reference", "--a: var(--a)", 37],
  ["self reference with an internal fallback", "--a: var(--a, 12px)", 37],
  ["mutual reference", "--a: var(--b); --b: var(--a)", 37],
  [
    "mutual reference with an internal fallback",
    "--a: var(--b); --b: var(--a, 12px)",
    37,
  ],
  ["valid chain", "--a: var(--b); --b: 20px", 20],
  ["missing variable fallback", "--b: 20px", 37],
  ["cycle in an unused fallback", "--a: var(--b, var(--a)); --b: 20px", 20],
  [
    "acyclic fallback dependency",
    "--a: var(--b, var(--c)); --b: 20px; --c: 30px",
    20,
  ],
])("resolves %s without recursive failure", (_name, declarations, expected) => {
  registerCSS(`.sample { ${declarations}; width: var(--a, 37px); }`, {
    inlineVariables: false,
  });
  render(<View testID="sample" className="sample" />);
  expect(screen.getByTestId("sample").props.style).toStrictEqual({
    width: expected,
  });
});

test.each([
  ["directly", ".sample { width: var(--x, var(--x, 1px)); }"],
  [
    "through another variable",
    ".sample { --size: var(--x, 1px); width: var(--x, var(--size)); }",
  ],
  [
    "that is `initial`",
    ".sample { --x: initial; width: var(--x, var(--x, 1px)); }",
  ],
  [
    "that inherits no value",
    ".parent { --x: var(--missing); } .sample { width: var(--x, var(--x, 1px)); }",
  ],
  // A value that inherits takes a non-inheriting property's value where it is declared
  [
    "that doesn't inherit",
    `@property --n { syntax: "*"; inherits: false; }
     .parent { --a: var(--n, var(--n, 1px)); } .sample { width: var(--a, 9px); }`,
  ],
])("a fallback that reads the same variable is not a cycle: %s", (_, css) => {
  registerCSS(`${css} .sample { height: var(--x, 2px); }`, {
    inlineVariables: false,
  });
  render(
    <View className="parent">
      <View testID="sample" className="sample" />
    </View>,
  );
  expect(screen.getByTestId("sample").props.style).toStrictEqual({
    width: 1,
    height: 2,
  });
});

// Each level reads the next one twice, and the last one is never set
describe("a chain of fallbacks that read the same variable takes linear work", () => {
  const chain = (prefix: string, depth: number) =>
    Object.fromEntries(
      Array.from({ length: depth }, (_, level): [string, StyleDescriptor] => {
        const next = `${prefix}${level + 1}`;
        return [`${prefix}${level}`, [{}, "var", [next, [{}, "var", [next]]]]];
      }),
    );

  const countReads = (run: (get: Getter) => void) => {
    let reads = 0;
    run((observable) => {
      reads++;
      return observable.get();
    });
    return reads;
  };

  test("on the element", () => {
    const reads = (depth: number) =>
      countReads((get) => {
        const inlineVariables = {
          [VAR_SYMBOL]: "inline" as const,
          ...chain("own", depth),
        };
        expect(
          resolveValue([{}, "var", ["own0", 5]], get, { inlineVariables }),
        ).toBe(5);
      });

    expect(reads(12)).toBeLessThanOrEqual(2 * reads(6));
  });

  test("in non-inheriting properties", () => {
    registerCSS(
      Array.from(
        { length: 13 },
        (_, level) =>
          `@property --np${level} { syntax: "*"; inherits: false; }`,
      ).join(""),
    );
    const reads = (depth: number) =>
      countReads((get) => {
        const variables = {
          [VAR_SYMBOL]: true as const,
          ...chain("np", depth),
          result: [{}, "var", ["np0", 5]] as StyleDescriptor,
        };
        substituteOwnReferences(
          variables,
          new Map(Object.entries(variables)),
          new Set(),
          undefined,
          get,
        );
        expect(variables.result).toBe(5);
      });

    expect(reads(12)).toBeLessThanOrEqual(2 * reads(6));
  });
});

// A fallback that is used counts towards a cycle. --b is never set, so --a uses its own
test.each([
  [
    "on the element",
    ".sample { --a: var(--b, var(--a, 1px)); width: var(--a, var(--a, 3px)); }",
  ],
  [
    "in non-inheriting properties",
    `@property --a { syntax: "*"; inherits: false; }
     @property --b { syntax: "*"; inherits: false; }
     .parent { --a: var(--b, var(--a, 1px)); --c: var(--a, var(--a, 3px)); }
     .sample { width: var(--c, 9px); }`,
  ],
  [
    "in non-inheriting properties on :root",
    `@property --a { syntax: "*"; inherits: false; }
     @property --b { syntax: "*"; inherits: false; }
     :root { --a: var(--b, var(--a, 1px)); --c: var(--a, var(--a, 3px)); }
     .sample { width: var(--c, 9px); }`,
  ],
])("a variable that reads itself in a fallback is a cycle: %s", (_, css) => {
  registerCSS(css, { inlineVariables: false });
  render(
    <View className="parent">
      <View testID="sample" className="sample" />
    </View>,
  );
  expect(screen.getByTestId("sample").props.style).toStrictEqual({ width: 3 });
});

// --a is in a cycle by itself and in another with --b, so neither has a value
test.each([
  ["--a first", "color: var(--a, blue); background-color: var(--b, green)"],
  ["--b first", "background-color: var(--b, green); color: var(--a, blue)"],
])("two cycles through one variable are both found: %s", (_, declarations) => {
  registerCSS(
    `.sample { --a: var(--a) var(--b); --b: var(--a, red); ${declarations}; }`,
    { inlineVariables: false },
  );
  render(<View testID="sample" className="sample" />);
  expect(screen.getByTestId("sample").props.style).toStrictEqual({
    color: "blue",
    backgroundColor: "green",
  });
});

test("two cycles through one non-inheriting property are both found", () => {
  registerCSS(
    `@property --a { syntax: "*"; inherits: false; }
     @property --b { syntax: "*"; inherits: false; }
     .parent { --a: var(--a) var(--b); --b: var(--a, 1px); --c: var(--a, var(--b, 3px)); }
     .sample { width: var(--c, 9px); }`,
    { inlineVariables: false },
  );
  render(
    <View className="parent">
      <View testID="sample" className="sample" />
    </View>,
  );
  expect(screen.getByTestId("sample").props.style).toStrictEqual({ width: 3 });
});

test("a cycle through :root resolves to the reader's fallback, not an internal one", () => {
  registerCSS(
    `:root { --a: var(--b, 12px); --b: var(--a); } .sample { width: var(--a, 37px); }`,
    { inlineVariables: false },
  );
  render(<View testID="sample" className="sample" />);
  expect(screen.getByTestId("sample").props.style).toStrictEqual({ width: 37 });
});

test("a cycle through an ancestor's variables resolves to the reader's fallback, not an internal one", () => {
  registerCSS(
    `.parent { --a: var(--b, 3px); --b: var(--a); } .sample { width: var(--a, 5px); }`,
    { inlineVariables: false },
  );
  render(
    <View className="parent">
      <View testID="sample" className="sample" />
    </View>,
  );
  expect(screen.getByTestId("sample").props.style).toStrictEqual({ width: 5 });
});

test("a variable outside a cycle can use a fallback for the invalid variable", () => {
  registerCSS(
    `.sample { --a: var(--b); --b: var(--a); --c: var(--a, 42px); width: var(--c); }`,
    { inlineVariables: false },
  );
  render(<View testID="sample" className="sample" />);
  expect(screen.getByTestId("sample").props.style).toStrictEqual({ width: 42 });
});

test("repeated sibling variable references are not cycles", () => {
  registerCSS(`.sample { --a: 20px; width: calc(var(--a) + var(--a)); }`, {
    inlineVariables: false,
  });
  render(<View testID="sample" className="sample" />);
  expect(screen.getByTestId("sample").props.style).toStrictEqual({ width: 40 });
});

const nested = (
  <View className="parent">
    <View className="mid">
      <View testID="child" className="child" />
    </View>
  </View>
);

// A variable reaches a descendant unresolved, so this cycle closes on the element that reads it
test("one variable reached again from two branches of one value, inherited, drops the reading declaration", () => {
  registerCSS(
    `.parent { --a: red; --b: blue; --c: green; --unrelated: 1; }
     .mid { --a: var(--b) var(--c); --b: var(--a); --c: var(--a); --unrelated: 0.5; }
     .child { color: var(--a); opacity: var(--unrelated); }`,
    { inlineVariables: false },
  );
  render(nested);
  expect(screen.getByTestId("child").props.style).toStrictEqual({
    opacity: 0.5,
  });
});

test("a cycle in a variable declared once is cut by the compiler", () => {
  registerCSS(
    `.mid { --unrelated: 0.5; }
     .child { --z: var(--z); width: var(--z); opacity: var(--unrelated); }`,
  );
  render(nested);
  expect(screen.getByTestId("child").props.style).toStrictEqual({
    opacity: 0.5,
  });
});
