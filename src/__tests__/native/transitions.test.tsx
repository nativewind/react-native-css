import { StyleSheet } from "react-native";

import { render, screen } from "@testing-library/react-native";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";
import { cubicBezier } from "react-native-reanimated";

// Observe the engine's transition contract before Reanimated consumes it.
// Intermediate frame and final rendering assertions belong to the native suite.
jest.mock("../../native/reanimated", () => ({
  animatedComponentFamily: (component: unknown) => component,
}));
const style = () =>
  StyleSheet.flatten(screen.getByTestId(testID).props.style) as
    | Record<string, unknown>
    | undefined;
beforeEach(() =>
  registerCSS(
    `.motion { transition: width 1s linear; } .first { width: 100px; } .second { width: 200px; }`,
  ),
);

test("basic transition supplies metadata and the changed target", () => {
  render(<View testID={testID} className="motion" />);
  expect(style()).toMatchObject({
    transitionProperty: ["width"],
    transitionDuration: [1000],
    transitionDelay: [0],
    transitionTimingFunction: "linear",
  });
  expect(style()?.width).toBeUndefined();
  screen.rerender(<View testID={testID} className="motion first" />);
  expect(style()).toMatchObject({ width: 100, transitionDuration: [1000] });
});

test("updating transition target does not retain the previous value", () => {
  render(<View testID={testID} className="motion first" />);
  expect(style()?.width).toBe(100);
  screen.rerender(<View testID={testID} className="motion second" />);
  expect(style()).toMatchObject({ width: 200, transitionProperty: ["width"] });
});

test("removing a target or transition clears its fields and supports restoration", () => {
  render(<View testID={testID} className="motion first" />);
  screen.rerender(<View testID={testID} className="motion" />);
  expect(style()?.width).toBeUndefined();
  expect(style()?.transitionDuration).toEqual([1000]);
  screen.rerender(<View testID={testID} className="second" />);
  expect(style()?.width).toBe(200);
  expect(style()?.transitionProperty).toBeUndefined();
  expect(style()?.transitionDuration).toBeUndefined();
  screen.rerender(<View testID={testID} className="motion first" />);
  expect(style()).toMatchObject({ width: 100, transitionDuration: [1000] });
});

describe("transition-property mapped style keys (#532)", () => {
  test.each([
    ["scale", ["transform"], "scale: 1.5;"],
    ["translate", ["transform"], "translate: 10px 20px;"],
    ["rotate", ["transform"], "rotate: 45deg;"],
    [
      "background-image",
      ["experimental_backgroundImage"],
      "background-image: linear-gradient(red, blue);",
    ],
    [
      "border-inline-start-color",
      ["borderStartColor"],
      "border-inline-start-color: red;",
    ],
    [
      "border-inline-end-color",
      ["borderEndColor"],
      "border-inline-end-color: red;",
    ],
    [
      "border-inline-start-width",
      ["borderStartWidth"],
      "border-inline-start-width: 2px;",
    ],
    [
      "border-inline-end-width",
      ["borderEndWidth"],
      "border-inline-end-width: 2px;",
    ],
    [
      "border-block-start-width",
      ["borderTopWidth"],
      "border-block-start-width: 2px;",
    ],
    [
      "border-block-end-width",
      ["borderBottomWidth"],
      "border-block-end-width: 2px;",
    ],
    ["font-variant-caps", ["fontVariant"], "font-variant-caps: small-caps;"],
    ["corner-shape", ["borderCurve"], "corner-shape: squircle;"],
    ["outline-offset", ["outlineOffset"], "outline-offset: 4px;"],
  ])(
    "maps single-key %s to %j and matches the compiled style key",
    (cssProp, expectedKeys, sampleDecl) => {
      registerCSS(
        `.t { transition-property: ${cssProp}; } .s { ${sampleDecl} }`,
      );
      render(<View testID={testID} className="t" />);
      const transitionProp = style()?.transitionProperty as string[];
      expect(transitionProp).toEqual(expectedKeys);
      screen.unmount();

      render(<View testID={testID} className="s" />);
      const writtenKeys = Object.keys(style() ?? {});
      expect(writtenKeys.length).toBeGreaterThan(0);
      for (const key of writtenKeys) {
        expect(transitionProp).toContain(key);
      }
    },
  );

  test.each([
    [
      "margin",
      [
        "margin: 10px;",
        "margin: 1px 2px;",
        "margin-inline: 4px;",
        "margin-block: 6px;",
      ],
    ],
    ["margin-inline", ["margin-inline: 10px;", "margin-inline: 4px 8px;"]],
    ["margin-block", ["margin-block: 10px;", "margin-block: 4px 8px;"]],
    [
      "padding",
      [
        "padding: 10px;",
        "padding: 1px 2px;",
        "padding-inline: 4px;",
        "padding-block: 6px;",
      ],
    ],
    ["padding-inline", ["padding-inline: 10px;", "padding-inline: 4px 8px;"]],
    ["padding-block", ["padding-block: 10px;", "padding-block: 4px 8px;"]],
    [
      "inset",
      [
        "inset: 10px;",
        "inset: 1px 2px;",
        "inset-inline: 4px;",
        "inset-block: 6px;",
      ],
    ],
    ["inset-inline", ["inset-inline: 10px;", "inset-inline: 4px 8px;"]],
    ["inset-block", ["inset-block: 10px;", "inset-block: 4px 8px;"]],
    [
      "border-width",
      [
        "border-width: 2px;",
        "border-width: 1px 2px;",
        "border-inline-width: 3px;",
      ],
    ],
    [
      "border-color",
      [
        "border-color: red;",
        "border-color: red blue;",
        "border-inline-color: green;",
        "border-block-color: yellow;",
      ],
    ],
    [
      "border-inline-color",
      ["border-inline-color: red;", "border-inline-color: red blue;"],
    ],
    [
      "border-block-color",
      ["border-block-color: red;", "border-block-color: red blue;"],
    ],
    [
      "border-inline-width",
      ["border-inline-width: 2px;", "border-inline-width: 1px 3px;"],
    ],
    [
      "border-block-width",
      ["border-block-width: 2px;", "border-block-width: 1px 3px;"],
    ],
    [
      "border-radius",
      [
        "border-radius: 8px;",
        "border-radius: 4px 8px;",
        "border-start-start-radius: 6px;",
      ],
    ],
    [
      "border",
      [
        "border: 1px solid red;",
        "border-width: 1px 2px;",
        "border-color: red blue;",
      ],
    ],
    ["border-top", ["border-top: 2px solid red;"]],
    ["border-right", ["border-right: 2px solid red;"]],
    ["border-bottom", ["border-bottom: 2px solid red;"]],
    ["border-left", ["border-left: 2px solid red;"]],
    ["border-block", ["border-block: 2px solid red;"]],
    ["border-block-start", ["border-block-start: 2px solid red;"]],
    ["border-block-end", ["border-block-end: 2px solid red;"]],
    ["border-inline", ["border-inline: 2px solid red;"]],
    ["border-inline-start", ["border-inline-start: 2px solid red;"]],
    ["border-inline-end", ["border-inline-end: 2px solid red;"]],
    ["gap", ["gap: 8px;", "gap: 4px 12px;"]],
    ["flex", ["flex: 1 0 100px;"]],
    ["flex-flow", ["flex-flow: row wrap;"]],
    ["text-decoration", ["text-decoration: underline red;"]],
    ["text-shadow", ["text-shadow: 1px 2px 3px red;"]],
  ])(
    "expands shorthand %s to cover every compiled React Native style key",
    (cssProp, sampleDecls) => {
      const sampleRules = sampleDecls
        .map((decl, index) => `.s${index} { ${decl} }`)
        .join(" ");
      registerCSS(`.t { transition-property: ${cssProp}; } ${sampleRules}`);

      render(<View testID={testID} className="t" />);
      const transitionProp = style()?.transitionProperty as string[];
      expect(Array.isArray(transitionProp)).toBe(true);
      expect(transitionProp.length).toBeGreaterThan(1);
      screen.unmount();

      for (let i = 0; i < sampleDecls.length; i++) {
        render(<View testID={testID} className={`s${i}`} />);
        const writtenKeys = Object.keys(style() ?? {});
        expect(writtenKeys.length).toBeGreaterThan(0);
        for (const key of writtenKeys) {
          expect(transitionProp).toContain(key);
        }
        screen.unmount();
      }
    },
  );

  test("aligns duration, delay, and timing function in multi-property transition shorthand", () => {
    registerCSS(
      `.t { transition: gap 1s ease-in 100ms, opacity 2s linear 200ms; }`,
    );
    render(<View testID={testID} className="t" />);
    expect(style()).toStrictEqual({
      transitionProperty: ["gap", "opacity", "rowGap", "columnGap"],
      transitionDuration: [1000, 2000, 1000, 1000],
      transitionDelay: [100, 200, 100, 100],
      transitionTimingFunction: ["ease-in", "linear", "ease-in", "ease-in"],
    });
  });

  test("aligns cubic-bezier timing functions across expanded properties", () => {
    registerCSS(
      `.t { transition: gap 1s cubic-bezier(0.25, 0.5, 0.75, 1), opacity 2s linear; }`,
    );
    render(<View testID={testID} className="t" />);
    const curve = cubicBezier(0.25, 0.5, 0.75, 1);
    expect(style()).toEqual({
      transitionProperty: ["gap", "opacity", "rowGap", "columnGap"],
      transitionDuration: [1000, 2000, 1000, 1000],
      transitionDelay: [0],
      transitionTimingFunction: [curve, "linear", curve, curve],
    });
  });

  test("keeps single-item shorthand metadata concise when a shorthand expands", () => {
    registerCSS(`.t { transition: gap 300ms linear; }`);
    render(<View testID={testID} className="t" />);
    expect(style()).toStrictEqual({
      transitionProperty: ["gap", "rowGap", "columnGap"],
      transitionDuration: [300],
      transitionDelay: [0],
      transitionTimingFunction: "linear",
    });
  });

  test("keeps the last occurrence of overlapping properties last (CSS Transitions §2.1)", () => {
    registerCSS(
      `.a { transition: scale 1s ease-in, rotate 2s linear; }
       .b { transition: gap 1s ease-in, row-gap 2s linear; }
       .c { transition: gap 1s ease-in, all 2s linear; }
       .d { transition: all 1s ease-in, gap 2s linear; }`,
    );
    render(<View testID={testID} className="a" />);
    // Reanimated keeps a repeated key's last occurrence
    expect(style()).toStrictEqual({
      transitionProperty: ["transform", "transform"],
      transitionDuration: [1000, 2000],
      transitionDelay: [0, 0],
      transitionTimingFunction: ["ease-in", "linear"],
    });

    // gap's rowGap is not appended: the later row-gap entry names it
    screen.rerender(<View testID={testID} className="b" />);
    expect(style()).toStrictEqual({
      transitionProperty: ["gap", "rowGap", "columnGap"],
      transitionDuration: [1000, 2000, 1000],
      transitionDelay: [0],
      transitionTimingFunction: ["ease-in", "linear", "ease-in"],
    });

    // A later `all` names rowGap and columnGap too, so they are not appended:
    // Reanimated stops at `all`, and anything after it would keep gap's timing
    screen.rerender(<View testID={testID} className="c" />);
    expect(style()).toStrictEqual({
      transitionProperty: ["gap", "all"],
      transitionDuration: [1000, 2000],
      transitionDelay: [0, 0],
      transitionTimingFunction: ["ease-in", "linear"],
    });

    // An earlier `all` does not: gap's keys follow it and win
    screen.rerender(<View testID={testID} className="d" />);
    expect(style()).toStrictEqual({
      transitionProperty: ["all", "gap", "rowGap", "columnGap"],
      transitionDuration: [1000, 2000, 2000, 2000],
      transitionDelay: [0],
      transitionTimingFunction: ["ease-in", "linear", "linear", "linear"],
    });
  });

  test("aligns separate transition-* longhands in the same rule regardless of order", () => {
    registerCSS(
      `.a {
        transition-property: gap, opacity;
        transition-duration: 1s, 2s;
        transition-delay: 100ms, 200ms;
        transition-timing-function: ease-in, linear;
      }
      .b {
        transition-duration: 1s, 2s;
        transition-timing-function: ease-in, linear;
        transition-property: gap, opacity;
      }`,
    );
    render(<View testID={testID} className="a" />);
    expect(style()).toStrictEqual({
      transitionProperty: ["gap", "opacity", "rowGap", "columnGap"],
      transitionDuration: [1000, 2000, 1000, 1000],
      transitionDelay: [100, 200, 100, 100],
      transitionTimingFunction: ["ease-in", "linear", "ease-in", "ease-in"],
    });

    screen.rerender(<View testID={testID} className="b" />);
    expect(style()).toStrictEqual({
      transitionProperty: ["gap", "opacity", "rowGap", "columnGap"],
      transitionDuration: [1000, 2000, 1000, 1000],
      transitionTimingFunction: ["ease-in", "linear", "ease-in", "ease-in"],
    });
  });

  test("cycles shorter duration lists over expanded properties and preserves single-value overrides", () => {
    registerCSS(
      `.cycled {
        transition-property: width, gap, opacity;
        transition-duration: 100ms, 200ms;
      }
      .overridden {
        transition: gap 1s, opacity 2s;
        transition-duration: 500ms;
      }`,
    );
    render(<View testID={testID} className="cycled" />);
    expect(style()).toStrictEqual({
      transitionProperty: ["width", "gap", "opacity", "rowGap", "columnGap"],
      transitionDuration: [100, 200, 100, 200, 200],
    });

    screen.rerender(<View testID={testID} className="overridden" />);
    expect(style()).toStrictEqual({
      transitionProperty: ["gap", "opacity", "rowGap", "columnGap"],
      transitionDuration: [500],
      transitionDelay: [0],
      transitionTimingFunction: "ease",
    });
  });

  test("drops unsupported or mixed none entries without misaligning remaining properties", () => {
    registerCSS(
      `.dropped { transition: unknown-prop 1s ease-in, opacity 2s linear; }
       .mixed-none { transition: none 1s ease-in, width 2s linear; }
       .all-unsupported { transition: visibility 1s linear; }
       .prop-none { transition-property: none; }
       .prop-all { transition-property: all; }`,
    );
    render(<View testID={testID} className="dropped" />);
    expect(style()).toStrictEqual({
      transitionProperty: ["opacity"],
      transitionDuration: [2000],
      transitionDelay: [0],
      transitionTimingFunction: "linear",
    });

    screen.rerender(<View testID={testID} className="mixed-none" />);
    expect(style()).toStrictEqual({
      transitionProperty: ["width"],
      transitionDuration: [2000],
      transitionDelay: [0],
      transitionTimingFunction: "linear",
    });

    screen.rerender(<View testID={testID} className="all-unsupported" />);
    expect(style()?.transitionProperty).toEqual(["none"]);

    screen.rerender(<View testID={testID} className="prop-none" />);
    expect(style()?.transitionProperty).toEqual(["none"]);

    screen.rerender(<View testID={testID} className="prop-all" />);
    expect(style()?.transitionProperty).toEqual(["all"]);
  });

  test("maps transition-property resolved at runtime through CSS variables", () => {
    registerCSS(
      `.scale-var { --p: scale; transition-property: var(--p); }
       .dedup-var { --p: transform, translate, scale, rotate; transition-property: var(--p); }
       .gap-var { --p: gap; transition-property: var(--p); }
       .kebab-var { --p: background-color; transition-property: var(--p); }
       .all-var { --p: gap, all; transition-property: var(--p); }`,
      { inlineVariables: false },
    );

    render(<View testID={testID} className="scale-var" />);
    expect(style()).toStrictEqual({ transitionProperty: ["transform"] });

    screen.rerender(<View testID={testID} className="dedup-var" />);
    expect(style()).toStrictEqual({
      transitionProperty: ["transform", "transform", "transform", "transform"],
    });

    screen.rerender(<View testID={testID} className="gap-var" />);
    expect(style()).toStrictEqual({
      transitionProperty: ["gap", "rowGap", "columnGap"],
    });

    screen.rerender(<View testID={testID} className="kebab-var" />);
    expect(style()).toStrictEqual({ transitionProperty: ["backgroundColor"] });

    // A later `all` keeps gap's rowGap and columnGap from being appended
    screen.rerender(<View testID={testID} className="all-var" />);
    expect(style()).toStrictEqual({ transitionProperty: ["gap", "all"] });
  });

  test("keeps every entry at its position when the timing list comes from another rule", () => {
    registerCSS(
      `.p { transition-property: opacity, margin, width; }
       .d { transition-duration: 1s, 2s, 3s; }`,
    );
    render(<View testID={testID} className="p d" />);
    const { transitionProperty, transitionDuration } = style() ?? {};
    // opacity, margin and width keep the durations they had before margin expanded
    expect((transitionProperty as string[]).slice(0, 3)).toEqual([
      "opacity",
      "margin",
      "width",
    ]);
    expect(transitionDuration).toEqual([1000, 2000, 3000]);
  });

  test("keeps every entry at its position when the timing list is a runtime variable", () => {
    registerCSS(
      `:root { --d: 1s, 2s, 3s; }
       .p { transition-property: transform, scale, opacity; transition-duration: var(--d); }`,
      { inlineVariables: false },
    );
    render(<View testID={testID} className="p" />);
    expect(style()).toMatchObject({
      transitionProperty: ["transform", "transform", "opacity"],
      transitionDuration: [1000, 2000, 3000],
    });
  });
});

describe.each([
  ["inlined variables", undefined],
  ["kept variables", false],
] as const)("calc() with times, %s", (_, inlineVariables) => {
  function renderDeclaration(declaration: string) {
    registerCSS(
      `.timed { --time: 2s; --index: 3; ${declaration}; }
       @keyframes fade { from { opacity: 0 } to { opacity: 1 } }`,
      { inlineVariables },
    );
    render(<View testID={testID} className="timed" />);
    return style();
  }

  // A list or a single value, depending on whether the compiler or the runtime worked it out
  test.each([
    ["transition-duration: calc(2s * 2)", "transitionDuration", 4000],
    ["transition-duration: calc(var(--time) * 2)", "transitionDuration", 4000],
    ["transition-delay: calc(var(--index) * 100ms)", "transitionDelay", 300],
    ["animation-delay: calc(var(--index) * 0.1s)", "animationDelay", 300],
    ["animation-duration: max(var(--time), 500ms)", "animationDuration", 2000],
    [
      "animation: fade calc(var(--index) * 100ms) linear",
      "animationDuration",
      300,
    ],
    [
      "animation: fade 1s linear calc(var(--index) * 100ms)",
      "animationDelay",
      300,
    ],
  ])("%s", (declaration, property, ms) => {
    expect([renderDeclaration(declaration)?.[property]].flat()).toStrictEqual([
      ms,
    ]);
  });
});
