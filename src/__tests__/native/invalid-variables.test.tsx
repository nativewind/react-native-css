import { render, screen } from "@testing-library/react-native";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";
import { vars } from "react-native-css/native";

function styleOf(
  css: string,
  inlineVariables: false | undefined,
  style?: object,
) {
  registerCSS(css, { inlineVariables });
  render(<View testID={testID} className="test" style={style} />);
  return screen.getByTestId(testID).props.style as unknown;
}

describe.each([
  ["inlined variables", undefined],
  ["kept variables", false],
] as const)("%s", (_, inlineVariables) => {
  // css-variables-1 §3.1: one var() without a value or a fallback makes the whole value invalid
  test.each([
    "--a: 5px var(--missing); width: var(--a, 10px);",
    "--a: 5px, var(--missing); width: var(--a, 10px);",
    "--a: var(--missing) var(--missing); width: var(--a, 10px);",
    "--a: 5px var(--missing, var(--other)); width: var(--a, 10px);",
    "--b: 5px var(--missing); --a: var(--b); width: var(--a, 10px);",
    "--b: 5px var(--missing); --a: 1px var(--b); width: var(--a, 10px);",
    "--b: initial; --a: 5px var(--b); width: var(--a, 10px);",
    "--a: calc(var(--missing) + 5px); width: var(--a, 10px);",
    "--a: 5px var(--a); width: var(--a, 10px);",
  ])("%s takes the fallback", (declarations) => {
    expect(styleOf(`.test { ${declarations} }`, inlineVariables)).toStrictEqual(
      { width: 10 },
    );
  });

  test.each([
    ["translate(var(--a, 10px))", "5px, var(--missing)", { translateX: 10 }],
    ["rotate(var(--a, 10deg))", "5deg var(--missing)", { rotate: "10deg" }],
  ])("transform: %s", (transform, value, expected) => {
    const style = styleOf(
      `.test { --a: ${value}; transform: ${transform}; }`,
      inlineVariables,
    ) as { transform: object[] };

    expect(style.transform[0]).toStrictEqual(expected);
  });

  test.each([
    "--a: 5px var(--missing); width: var(--a);",
    "--a: 5px var(--missing); --b: var(--a) 1px; width: var(--b);",
  ])("%s is the same as a variable missing all of it", (declarations) => {
    const style = styleOf(`.test { ${declarations} }`, inlineVariables);

    expect(style).toStrictEqual({});
  });

  // An empty value is a value: `var(--x,)`, `--x: ;` and what they are built from
  test.each([
    "--a: 5px var(--x,); width: var(--a, 10px);",
    "--a: 5px var(--x, ); width: var(--a, 10px);",
    "--b: var(--x,); --a: 5px var(--b); width: var(--a, 10px);",
    "--x: ; --a: 5px var(--x); width: var(--a, 10px);",
    "--a: 5px var(--x, 1ch); width: var(--a, 10px);",
  ])("%s keeps the value", (declarations) => {
    const { width } = styleOf(`.test { ${declarations} }`, inlineVariables) as {
      width: unknown;
    };

    // Inlined, a lone token is no list
    expect([width].flat()).toStrictEqual([5]);
  });

  test("a discarded value doesn't make the one that replaces it invalid", () => {
    expect(
      styleOf(
        `.test { --a: 5px var(--missing); --b: var(--a, 1px) 2px; margin: var(--b); }`,
        inlineVariables,
      ),
    ).toStrictEqual({
      marginTop: 1,
      marginRight: 2,
      marginBottom: 1,
      marginLeft: 2,
    });
  });

  test("a second property gets the same answer", () => {
    expect(
      styleOf(
        `.test { --a: 5px var(--missing); width: var(--a, 10px); height: var(--a, 11px); min-width: var(--a); }`,
        inlineVariables,
      ),
    ).toStrictEqual({ width: 10, height: 11 });
  });

  test.each([
    [":root", ":root { --a: 5px var(--missing); }"],
    ["*", "* { --a: 5px var(--missing); }"],
  ])("a %s declaration", (_, rule) => {
    expect(
      styleOf(`${rule} .test { width: var(--a, 10px); }`, inlineVariables),
    ).toStrictEqual({ width: 10 });
  });

  // Invalid, a registered property has its initial value
  test("a registered property takes its initial value", () => {
    expect(
      styleOf(
        `@property --a { syntax: "<length>"; inherits: false; initial-value: 7px; }
         .test { --a: 5px var(--missing); width: var(--a, 10px); }`,
        inlineVariables,
      ),
    ).toStrictEqual({ width: 7 });
  });

  // Invalid, a typed property is `unset`, so an inheriting one takes the ancestor's value
  test("an inheriting registered property takes the ancestor's value", () => {
    registerCSS(
      `@property --a { syntax: "<length>"; inherits: true; initial-value: 7px; }
       .parent { --a: 3px; }
       .test { --a: 5px var(--missing); width: var(--a, 10px); }
       .other { --a: 1px; }`,
      { inlineVariables },
    );
    render(
      <View className="parent">
        <View testID={testID} className="test" />
      </View>,
    );

    expect(screen.getByTestId(testID).props.style).toStrictEqual({ width: 3 });
  });

  test("an invalid font-size and color keep the inherited ones", () => {
    registerCSS(
      `.parent { font-size: 20px; color: red; }
       .test { font-size: var(--missing); color: var(--missing); width: 2em; border-color: currentcolor; }
       .other { font-size: 10px; color: blue; }`,
      { inlineVariables },
    );
    render(
      <View className="parent">
        <View testID={testID} className="test" />
      </View>,
    );

    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      width: 40,
      borderColor: "#f00",
    });
  });

  // The "space toggle": `--x: ;` is an empty value, where `initial` is none
  test.each([
    ["", 10],
    [".test { --x: ; }", 5],
  ])("a :root `initial` overridden by `%s`", (override, expected) => {
    const { width } = styleOf(
      `:root { --x: initial; } .test { --a: 5px var(--x); width: var(--a, 10px); } ${override}`,
      inlineVariables,
    ) as { width: unknown };

    expect([width].flat()).toStrictEqual([expected]);
  });

  test.each(["--x: ;", "--x: var(--y,);"])(
    "an ancestor's `%s` is an empty value",
    (declaration) => {
      registerCSS(
        `.parent { ${declaration} } .test { --a: 5px var(--x); width: var(--a, 10px); }`,
        { inlineVariables },
      );
      render(
        <View className="parent">
          <View testID={testID} className="test" />
        </View>,
      );

      const { width } = screen.getByTestId(testID).props.style as {
        width: unknown;
      };
      expect([width].flat()).toStrictEqual([5]);
    },
  );

  test("a chain reading each variable twice doesn't redo its work", () => {
    const chain = Array.from(
      { length: 40 },
      (_, i) => `--v${i}: var(--v${i + 1}) var(--v${i + 1});`,
    ).join(" ");

    expect(
      styleOf(`.test { ${chain} width: var(--v0, 10px); }`, inlineVariables),
    ).toStrictEqual({ width: 10 });
  });

  test("an empty value replaces an earlier rule's", () => {
    expect(
      styleOf(
        `.test { --x: 1px; } .test { --x: ; } .test { --a: 5px var(--x); width: var(--a, 10px); }`,
        inlineVariables,
      ),
    ).toStrictEqual({ width: [5] });
  });

  test("currentcolor without a color is no missing value", () => {
    expect(
      styleOf(
        `.test { --a: currentcolor; --b: 5px var(--a,); --c: var(--b) currentcolor; width: var(--c, 10px); }`,
        inlineVariables,
      ),
    ).toStrictEqual({ width: [5, "#000000", "#000000"] });
  });

  test("vars() supplies the value", () => {
    expect(
      styleOf(
        `.test { --a: 5px var(--x); width: var(--a, 10px); }`,
        inlineVariables,
        vars({ x: "1px" }),
      ),
    ).toStrictEqual({ width: [5, 1] });
  });

  // [what, sheet, style of .test inside .parent]
  test.each([
    [
      "an empty value hides the ancestor's",
      `.parent { --x: 20px; } .test { --x: ; width: var(--x, 10px); }`,
      {},
    ],
    [
      "an empty fallback hides the ancestor's value",
      `.parent { --x: 20px; } .test { --x: var(--missing,); width: var(--x); }`,
      {},
    ],
    [
      "an empty value hides :root's",
      `:root { --x: 20px; } .test { --x: ; width: var(--x); }`,
      {},
    ],
    [
      "an empty value hides *'s",
      `* { --x: 20px; } .test { --x: ; width: var(--x); }`,
      {},
    ],
    [
      "an empty value on * hides :root's",
      `* { --x: ; } :root { --x: 20px; } .test { width: var(--x); }`,
      {},
    ],
    [
      "an empty value in a list hides the ancestor's",
      `.parent { --x: 20px; } .test { --x: ; --a: 5px var(--x) 6px; padding: var(--a); }`,
      { paddingTop: 5, paddingRight: 6, paddingBottom: 5, paddingLeft: 6 },
    ],
    [
      "a list of empty values is empty",
      `.test { --x: ; --a: var(--x) var(--x); width: var(--a, 10px); }`,
      {},
    ],
    [
      "a shorthand skips an empty value",
      `.test { --x: ; margin: 1px var(--x) 2px; }`,
      { marginTop: 1, marginRight: 2, marginBottom: 1, marginLeft: 2 },
    ],
    [
      "a typed ancestor's wholly missing value is its initial value",
      `@property --a { syntax: "<length>"; inherits: true; initial-value: 7px; }
       .parent { --a: var(--missing); } .test { width: var(--a, 10px); }`,
      { width: 7 },
    ],
    [
      "an invalid typed value doesn't fall back to *",
      `@property --a { syntax: "<length>"; inherits: true; initial-value: 7px; }
       * { --a: 20px; } .parent { --a: 3px; }
       .test { --a: 5px var(--missing); width: var(--a, 10px); }`,
      { width: 3 },
    ],
    [
      "nor does one that doesn't inherit",
      `@property --a { syntax: "<length>"; inherits: false; initial-value: 7px; }
       * { --a: 20px; } .test { --a: 5px var(--missing); width: var(--a, 10px); }`,
      { width: 7 },
    ],
    [
      "an ancestor's empty fallback on a non-inheriting property is a value",
      `@property --local { syntax: "*"; inherits: false; }
       .parent { --a: 5px var(--b, var(--local,)) 6px; } .test { padding: var(--a, 10px); }`,
      { paddingTop: 5, paddingRight: 6, paddingBottom: 5, paddingLeft: 6 },
    ],
    [
      "a typed value invalid on the ancestor inherits :root's there",
      `@property --a { syntax: "<length>"; inherits: true; initial-value: 7px; }
       :root { --a: 20px; } .parent { --a: 5px var(--missing); } .test { width: var(--a, 10px); }`,
      { width: 20 },
    ],
    [
      "a typed value that is wholly missing is its initial value",
      `@property --a { syntax: "<length>"; inherits: true; initial-value: 7px; }
       .test { --a: var(--missing); width: var(--a, 10px); }`,
      { width: 7 },
    ],
    [
      "a shorthand drops a fallback it can't read",
      `.test { margin: 1px var(--x, 1ch) 2px; }`,
      {},
    ],
    [
      "a shorthand drops an `initial` variable",
      `.test { --x: initial; margin: 1px var(--x) 2px; }`,
      {},
    ],
    [
      "a shorthand reads a variable ending in an empty value",
      `.test { --a: 2px var(--x,); margin: 1px var(--a) 3px; }`,
      { marginTop: 1, marginRight: 2, marginBottom: 3, marginLeft: 2 },
    ],
    [
      "a shorthand reads a lone length beside an empty value",
      `.test { --a: 5px var(--x,); margin: var(--a); }`,
      { margin: 5 },
    ],
    [
      "a variable passes the reader's fallback on through an alias",
      `:root { --brand: var(--custom); --button: var(--brand, 42px); } .test { width: var(--button); }`,
      { width: 42 },
    ],
    [
      "a list passes it on too",
      `.test { --a: var(--missing); --b: var(--a); --c: 1px var(--b, 5px); padding: var(--c, 10px); }`,
      { paddingTop: 1, paddingRight: 5, paddingBottom: 1, paddingLeft: 5 },
    ],
  ])("%s", (_, css, expected) => {
    registerCSS(css, { inlineVariables });
    render(
      <View className="parent">
        <View testID={testID} className="test" />
      </View>,
    );

    expect(screen.getByTestId(testID).props.style ?? {}).toStrictEqual(
      expected,
    );
  });

  test.each(["inherit", "unset"])(
    "vars() set to `%s` with nothing to inherit",
    (keyword) => {
      expect(
        styleOf(
          `.test { --a: 5px var(--x); width: var(--a, 10px); }`,
          inlineVariables,
          vars({ x: keyword }),
        ),
      ).toStrictEqual({ width: 10 });
    },
  );

  // Inlining any of these would lose the reader's fallback
  test.each([
    ":root { --a: 5px var(--a); }",
    ":root { --a: 5px var(--b); --b: 1px var(--a); }",
    ":root { --a: var(--b); --b: var(--a); }",
    ":root { --x: 1px; } .test { --x: initial; --a: 5px var(--x); }",
    ":root { --x: 2px var(--missing); } .other { --x: 1px; } .test { --a: 5px var(--x); }",
    ":root { --x: INITIAL; } .test { --a: 5px var(--x); }",
    ".test { --x: inherit; --a: 5px var(--x); }",
    ".test { --b: initial; --a: calc(var(--b) + 5px); }",
    ".test { --b: initial; --a: 5px var(--missing, var(--b)); }",
    ".test { --c: initial; --b: var(--c); --a: 5px var(--b); }",
    ".test { --a: var(--missing); }",
    ".test { --b: var(--missing); --a: var(--b); }",
    // Read before it is declared
    ".test { --a: var(--missing, var(--b)); } :root { --b: 1px var(--x); --x: 2px var(--missing); }",
    ".test { --a: rgb(0 0 0 / var(--x)); } :root { --x: 0.5 var(--missing); }",
    ".test { --b: var(--c, 1px) var(--a, 1px); --c: var(--b, 1px); --a: var(--c, 2px); }",
    ".test { --a: env(unknown, var(--missing)); }",
    ".test { --a: /* comment */ initial; }",
  ])("%s gives no value", (css) => {
    expect(
      styleOf(`${css} .test { width: var(--a, 10px); }`, inlineVariables),
    ).toStrictEqual({ width: 10 });
  });
});
