import { render, screen } from "@testing-library/react-native";
import { View } from "react-native-css/components/View";
import { registerCSS } from "react-native-css/jest";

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
  ["directly", "var(--x, var(--x, 1px))"],
  ["through another variable", "var(--x, var(--y, var(--x, 1px)))"],
])(
  "a fallback that reads the same variable %s is not a cycle",
  (_name, value) => {
    registerCSS(`.sample { width: ${value}; height: var(--x, 2px); }`);
    render(<View testID="sample" className="sample" />);
    expect(screen.getByTestId("sample").props.style).toStrictEqual({
      width: 1,
      height: 2,
    });
  },
);

// A value that inherits takes a non-inheriting property's value where it is declared
test("a fallback that reads the same non-inheriting property is not a cycle", () => {
  registerCSS(
    `@property --n { syntax: "*"; inherits: false; }
     .parent { --a: var(--n, var(--n, 1px)); }
     .child { width: var(--a, 9px); }`,
    { inlineVariables: false },
  );
  render(
    <View className="parent">
      <View testID="sample" className="child" />
    </View>,
  );
  expect(screen.getByTestId("sample").props.style).toStrictEqual({ width: 1 });
});

// css-variables-1 §2.3: a reference in a fallback counts towards a cycle
test("a variable that reads itself in a fallback is a cycle", () => {
  registerCSS(
    `.sample { --a: var(--b, var(--a, 1px)); width: var(--a, var(--a, 3px)); }`,
    { inlineVariables: false },
  );
  render(<View testID="sample" className="sample" />);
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
