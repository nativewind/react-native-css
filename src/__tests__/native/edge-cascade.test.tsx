import { I18nManager, StyleSheet } from "react-native";

import { render, screen } from "@testing-library/react-native";
import { compile } from "react-native-css/compiler";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";
import { styled } from "react-native-css/native";

type Style = Record<string, unknown>;
type Value = string | number | undefined;
type Side = "left" | "right" | "top";

function first(style: Style, keys: string[]) {
  return keys.map((key) => style[key]).find((value) => value !== undefined);
}

const capital = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1);

/** Which way the app reads, and whether React Native treats left as start and right as end when right-to-left, as it does by default */
interface Direction {
  rtl: boolean;
  swap: boolean;
}

/** swapStyleLeftAndRight in YogaLayoutableShadowNode.cpp: left and right replace start and end before layout */
function swapLeftAndRight(family: string, style: Style): Style {
  const swapped = { ...style };
  const [base, suffix] = family.startsWith("border-")
    ? ["border", capital(family.slice("border-".length))]
    : [family, ""];
  for (const [physical, logical] of [
    ["Left", "Start"],
    ["Right", "End"],
  ] as const) {
    const from =
      family === "inset" ? physical.toLowerCase() : base + physical + suffix;
    if (swapped[from] !== undefined) {
      const inline = base === "border" ? "" : "Inline";
      swapped[base + inline + logical + suffix] = swapped[from];
      swapped[from] = undefined;
    }
  }
  return swapped;
}

/**
 * What React Native uses for a physical side. The spacing order is Yoga's (Style.h, and applyAliasedProps in
 * YogaLayoutableShadowNode.cpp); the border order is CascadedRectangleEdges::resolve in view/primitives.h.
 */
function readSide(
  family: string,
  written: Style,
  side: Side,
  { rtl, swap }: Direction,
) {
  const style = rtl && swap ? swapLeftAndRight(family, written) : written;
  const logical = (side === "left") !== rtl ? "Start" : "End";

  if (family === "border-width" || family === "border-color") {
    const suffix = family === "border-width" ? "Width" : "Color";
    return first(
      style,
      side === "top"
        ? [`borderBlockStart${suffix}`, `borderTop${suffix}`, `border${suffix}`]
        : [
            `border${capital(side)}${suffix}`,
            `border${logical}${suffix}`,
            `border${suffix}`,
          ],
    );
  }

  const key = (edge: string) =>
    family === "inset" && ["Left", "Right", "Top"].includes(edge)
      ? edge.toLowerCase()
      : `${family}${edge}`;

  return first(
    style,
    side === "top"
      ? [key("Top"), key("BlockStart"), key("Block"), key("Vertical"), family]
      : [
          key(`Inline${logical}`),
          key(capital(side)),
          key("Inline"),
          key("Horizontal"),
          family,
        ],
  );
}

const FORMS = [
  "all",
  "x",
  "y",
  "left",
  "right",
  "top",
  "start",
  "end",
  "block-start",
] as const;
type Form = (typeof FORMS)[number];

function declare(family: string, form: Form, value: string) {
  const [base, suffix] = family.startsWith("border-")
    ? ["border", family.slice("border".length)]
    : [family, ""];
  const edge = {
    "all": "",
    "x": "-inline",
    "y": "-block",
    "left": "-left",
    "right": "-right",
    "top": "-top",
    "start": "-inline-start",
    "end": "-inline-end",
    "block-start": "-block-start",
  }[form];
  const isInsetSide =
    base === "inset" && ["left", "right", "top"].includes(form);
  return `${isInsetSide ? form : `${base}${edge}`}${suffix}: ${value}`;
}

function covers(form: Form, side: Side, { rtl, swap }: Direction): boolean {
  const leftIsStart = !rtl || swap;
  switch (form) {
    case "all":
      return true;
    case "x":
      return side !== "top";
    case "y":
    case "block-start":
      return side === "top";
    case "start":
      return side === (rtl ? "right" : "left");
    case "end":
      return side === (rtl ? "left" : "right");
    case "left":
      return leftIsStart
        ? covers("start", side, { rtl, swap })
        : side === "left";
    case "right":
      return leftIsStart
        ? covers("end", side, { rtl, swap })
        : side === "right";
    default:
      return side === form;
  }
}

/** Start and end follow the element's direction, which the compiler can't know, so within one rule React Native's own order decides between one of them and left or right */
function dependsOnDirection(earlier: Form, later: Form) {
  const physical = (form: Form) => form === "left" || form === "right";
  const logical = (form: Form) => form === "start" || form === "end";
  return (
    (physical(earlier) && logical(later)) ||
    (logical(earlier) && physical(later))
  );
}

const { isRTL, doLeftAndRightSwapInRTL } = I18nManager;
function setDirection({ rtl, swap }: Direction) {
  I18nManager.isRTL = rtl;
  I18nManager.doLeftAndRightSwapInRTL = swap;
}
afterEach(() => {
  setDirection({ rtl: isRTL, swap: doLeftAndRightSwapInRTL });
});

function styleOf(css: string, className = "a b") {
  registerCSS(css, { inlineVariables: false });
  const { unmount } = render(<View testID={testID} className={className} />);
  const props = screen.getByTestId(testID).props as { style?: Style };
  const style = StyleSheet.flatten(props.style) as Style | undefined;
  unmount();
  return style ?? {};
}

describe.each<[string, Direction]>([
  ["left-to-right", { rtl: false, swap: true }],
  ["right-to-left", { rtl: true, swap: true }],
  [
    "right-to-left, with left and right kept physical",
    { rtl: true, swap: false },
  ],
])("%s", (_, direction) => {
  describe.each(["padding", "margin", "inset", "border-width", "border-color"])(
    "%s",
    (family) => {
      const [one, two, oneOut, twoOut] =
        family === "border-color"
          ? ["#111111", "#222222", "#111", "#222"]
          : ["3px", "7px", 3, 7];

      test.each([
        ["static", (value: string) => value, ""],
        ["var()", () => "var(--two)", ""],
        ["!important", (value: string) => value, " !important"],
      ])("the later %s declaration wins", (_, write, important) => {
        setDirection(direction);
        const wrong: string[] = [];

        for (const earlier of FORMS) {
          for (const later of FORMS) {
            const style = styleOf(`
              .a { ${declare(family, earlier, one)} }
              .b { --two: ${two}; ${declare(family, later, write(two))}${important} }
            `);
            for (const side of ["left", "right", "top"] as const) {
              const expected = covers(later, side, direction)
                ? twoOut
                : covers(earlier, side, direction)
                  ? oneOut
                  : undefined;
              const actual = readSide(family, style, side, direction) as Value;
              if (actual !== expected) {
                wrong.push(
                  `${earlier} then ${later}: ${side} is ${String(actual)}, not ${String(expected)}`,
                );
              }
            }
          }
        }

        expect(wrong).toStrictEqual([]);
      });

      test.each([
        ["static", (value: string) => value],
        ["var()", () => "var(--two)"],
      ])("the later %s declaration in one rule wins", (_, write) => {
        setDirection(direction);
        const wrong: string[] = [];

        for (const earlier of FORMS) {
          for (const later of FORMS) {
            if (dependsOnDirection(earlier, later)) continue;
            const style = styleOf(
              `.a { --two: ${two}; ${declare(family, earlier, one)}; ${declare(family, later, write(two))} }`,
              "a",
            );
            for (const side of ["left", "right", "top"] as const) {
              const expected = covers(later, side, direction)
                ? twoOut
                : covers(earlier, side, direction)
                  ? oneOut
                  : undefined;
              const actual = readSide(family, style, side, direction) as Value;
              if (actual !== expected) {
                wrong.push(
                  `${earlier} then ${later}: ${side} is ${String(actual)}, not ${String(expected)}`,
                );
              }
            }
          }
        }

        expect(wrong).toStrictEqual([]);
      });
    },
  );

  test("border-radius", () => {
    setDirection(direction);
    const flipped = direction.rtl && !direction.swap;
    const start = flipped ? "right" : "left";
    expect(
      styleOf(".a { border-top-left-radius: 3px } .b { border-radius: 7px }"),
    ).toStrictEqual({ borderRadius: 7 });
    expect(
      styleOf(
        `.a { border-start-start-radius: 3px } .b { border-top-${start}-radius: 7px }`,
      ),
    ).toStrictEqual({
      [flipped ? "borderTopRightRadius" : "borderTopLeftRadius"]: 7,
    });
    expect(
      styleOf(
        `.a { border-top-${start}-radius: 3px } .b { border-start-start-radius: 7px }`,
      ),
    ).toStrictEqual({ borderStartStartRadius: 7 });
  });
});

test("gap replaces row-gap and column-gap", () => {
  expect(
    styleOf(".a { column-gap: 3px; row-gap: 4px } .b { gap: 7px }"),
  ).toStrictEqual({ gap: 7 });
  expect(styleOf(".a { gap: 3px } .b { column-gap: 7px }")).toStrictEqual({
    gap: 3,
    columnGap: 7,
  });
});

test("the border shorthands that expand at runtime replace the edges they set", () => {
  expect(
    styleOf(
      ".a { border-left-width: 3px } .b { --w: 7px; border: var(--w) solid red }",
    ),
  ).toStrictEqual({ borderWidth: 7, borderStyle: "solid", borderColor: "red" });
  expect(
    styleOf(
      ".a { border-left-width: 3px } .b { --w: 7px; border-inline-width: var(--w) }",
    ),
  ).toStrictEqual({ borderStartWidth: 7, borderEndWidth: 7 });
});

test.each([
  ["border-inline", "left"],
  ["border-inline", "right"],
  ["border-inline-start", "left"],
  ["border-inline-end", "right"],
  ["border-block", "block-start"],
  ["border-block", "block-end"],
  ["border-block-start", "block-start"],
  ["border-block-end", "block-end"],
])("%s with a var() replaces an earlier %s border", (shorthand, side) => {
  const earlier = `border-${side}-width: 3px; border-${side}-color: blue`;
  const later = `--w: 7px; ${shorthand}: var(--w) solid red`;

  expect(styleOf(`.a { ${earlier} } .b { ${later} }`)).toStrictEqual(
    styleOf(`.b { ${later} }`, "b"),
  );
});

test("border-block-width with a var() replaces an earlier block side", () => {
  expect(
    styleOf(
      ".a { border-block-start-width: 3px; border-block-end-width: 3px } .b { --w: 7px; border-block-width: var(--w) }",
    ),
  ).toStrictEqual({ borderTopWidth: 7, borderBottomWidth: 7 });
});

test("an !important edge keeps its place over a later normal one", () => {
  expect(
    styleOf(".a { padding-left: 3px !important } .b { padding-inline: 7px }"),
  ).toStrictEqual({ paddingLeft: 3, paddingHorizontal: 7 });
  expect(
    styleOf(
      ".a { padding-left: 3px !important } .b { padding-inline: 7px !important }",
    ),
  ).toStrictEqual({ paddingHorizontal: 7 });
});

test("an !important edge replaces a normal one on another style prop", () => {
  registerCSS(".a { padding-left: 3px } .b { padding-inline: 7px !important }");
  const Mapped = styled(View, {
    contentClassName: "contentContainerStyle",
  } as never) as typeof View;
  render(<Mapped testID={testID} {...{ contentClassName: "a b" }} />);
  const props = screen.getByTestId(testID).props as Record<string, Style>;
  expect(StyleSheet.flatten(props.contentContainerStyle)).toStrictEqual({
    paddingHorizontal: 7,
  });
});

test("an unset edge leaves nothing behind once it is replaced", () => {
  expect(
    styleOf(".a { padding-left: unset } .b { padding-inline: 7px }"),
  ).toStrictEqual({ paddingHorizontal: 7 });
});

test.each([
  [
    "border-left-width: 3px; border: var(--seven) solid red",
    { borderWidth: 7, borderStyle: "solid", borderColor: "red" },
  ],
  [
    "border-top-left-radius: 3px; border-radius: var(--seven)",
    { borderRadius: 7 },
  ],
  ["column-gap: 3px; gap: var(--seven)", { gap: 7 }],
  ["padding-left: var(--seven); padding: 3px", { padding: 3 }],
  [
    "color: red; padding-left: var(--seven); padding-left: 3px",
    { color: "#f00", paddingLeft: 3 },
  ],
  [
    "padding-inline-start: 3px; padding: 5px 7px",
    { paddingTop: 5, paddingBottom: 5, paddingLeft: 7, paddingRight: 7 },
  ],
  [
    "padding-left: 3px; padding-inline: 5px 7px",
    { paddingInlineStart: 5, paddingInlineEnd: 7 },
  ],
  [
    "border-block-start: var(--seven) solid red; border-block: 2px solid blue",
    {
      borderTopWidth: 2,
      borderBottomWidth: 2,
      borderTopColor: "#00f",
      borderBottomColor: "#00f",
    },
  ],
])("in one rule, the later of `%s` wins", (declarations, expected) => {
  expect(styleOf(`.a { --seven: 7px; ${declarations} }`, "a")).toStrictEqual(
    expected,
  );
});

test.each([
  "padding-left: 3px; padding-left: var(--none)",
  "padding-left: 3px; padding: var(--none)",
  "border-width: 3px; border: var(--none)",
  "border-inline-start-width: 3px; border-inline-width: var(--none)",
])("a later variable that isn't set still replaces the edge: %s", (css) => {
  expect(styleOf(`.a { ${css} }`, "a")).toStrictEqual({});
});

test.each([
  [
    "border: var(--seven) dashed red; border: 2px solid blue",
    { borderWidth: 2, borderStyle: "solid", borderColor: "#00f" },
  ],
  [
    "border-inline: var(--seven) solid red; border-inline: 2px solid blue",
    {
      borderStartWidth: 2,
      borderEndWidth: 2,
      borderStartColor: "#00f",
      borderEndColor: "#00f",
    },
  ],
  [
    "border-block: var(--seven) solid red; border-block: 2px solid blue",
    {
      borderTopWidth: 2,
      borderBottomWidth: 2,
      borderTopColor: "#00f",
      borderBottomColor: "#00f",
    },
  ],
  [
    "border-inline-width: var(--seven); border-inline-width: 2px",
    { borderStartWidth: 2, borderEndWidth: 2 },
  ],
  [
    "border-block-start: var(--seven) solid red; border-block-start-width: 2px; border-block-start-color: blue",
    { borderTopWidth: 2, borderBlockStartColor: "#00f" },
  ],
  // The dashed style is still needed, so the whole border stays
  [
    "border: var(--seven) dashed red; border-width: 2px; border-color: blue",
    { borderWidth: 7, borderStyle: "dashed", borderColor: "red" },
  ],
])("after another property, `%s`", (declarations, expected) => {
  const css = `.a { color: green; ${declarations} } .b { --seven: 7px }`;
  registerCSS(css, { inlineVariables: false });
  render(<View testID={testID} className="a b" />);
  expect(
    StyleSheet.flatten(screen.getByTestId(testID).props.style as object),
  ).toStrictEqual({ color: "#008000", ...expected });
});

test("the dark half of light-dark() keeps track of the edges before it", () => {
  const rules = compile(
    ".a { border-left-color: var(--a); border-inline-start-color: green; border-inline-end-color: light-dark(rgb(var(--r) 0 0), blue); }",
    { inlineVariables: false },
  ).stylesheet().s?.[0]?.[1];
  expect(rules).toHaveLength(2);
  expect(JSON.stringify(rules)).not.toContain("borderLeftColor");
});

test("an unset edge beside another edge still replaces an earlier rule's", () => {
  expect(
    styleOf(
      ".a { padding-left: 3px; } .b { padding-left: unset; padding-top: 7px; }",
      "a b",
    ),
  ).not.toHaveProperty("paddingLeft", 3);
});

test("later edges win in a keyframe", () => {
  expect(
    compile(
      "@keyframes k { to { padding-left: 3px; padding-inline: 7px; } } .a { animation: k 1s; }",
    ).stylesheet().k,
  ).toStrictEqual([["k", [["to", [{ paddingHorizontal: 7 }]]]]]);
});

test.each(["& toString", "& constructor", "& __proto__"])(
  "a class mapped to `%s` compiles",
  (mapping) => {
    expect(() =>
      compile(`.a { @nativeMapping { color: ${mapping}; } color: red; }`),
    ).not.toThrow();
  },
);

test("a rule leaves the edges it does not set", () => {
  expect(
    styleOf(
      ".a { padding-left: 3px; padding-top: 3px; margin-left: 3px } .b { padding-inline: 7px }",
    ),
  ).toStrictEqual({ paddingTop: 3, marginLeft: 3, paddingHorizontal: 7 });
});

test("a rule that stops matching gives the earlier edge back", () => {
  registerCSS(".a { padding-left: 3px } .b:disabled { padding-inline: 7px }");
  const view = render(
    <View testID={testID} className="a b" {...{ disabled: true }} />,
  );
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    paddingHorizontal: 7,
  });
  view.rerender(
    <View testID={testID} className="a b" {...{ disabled: false }} />,
  );
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    paddingLeft: 3,
  });
});

test.each([
  ["inset: auto", ".a { inset: 0px } .b { inset: auto }", { inset: "auto" }],
  [
    "inset-inline: auto",
    ".a { inset-inline: 0px } .b { inset-inline: auto }",
    { insetInline: "auto" },
  ],
  [
    "inset-block: auto",
    ".a { inset-block: 0px } .b { inset-block: auto }",
    { insetBlock: "auto" },
  ],
  [
    "inset: auto 3px",
    ".a { inset: 0px } .b { inset: auto 3px }",
    { inset: 0, top: "auto", bottom: "auto", left: 3, right: 3 },
  ],
  [
    "inset-inline: auto 3px",
    ".b { inset-inline: auto 3px }",
    { insetInlineStart: "auto", insetInlineEnd: 3 },
  ],
  [
    "inset-block: 3px auto",
    ".b { inset-block: 3px auto }",
    { insetBlockStart: 3, insetBlockEnd: "auto" },
  ],
  [
    "inset-inline over inset",
    ".a { inset: 0px } .b { inset-inline: auto }",
    { inset: 0, insetInline: "auto" },
  ],
  ["inset over left", ".a { left: 0px } .b { inset: auto }", { inset: "auto" }],
  [
    "left over inset",
    ".a { inset: auto } .b { left: 5px }",
    { inset: "auto", left: 5 },
  ],
  [
    "an !important inset",
    ".a { inset: auto !important } .b { left: 5px }",
    { inset: "auto" },
  ],
  [
    "inset-inline-start",
    ".a { inset-inline-start: 0px } .b { inset-inline-start: auto }",
    { insetInlineStart: "auto" },
  ],
  [
    "inset-inline-end",
    ".a { inset-inline-end: 0px } .b { inset-inline-end: auto }",
    { insetInlineEnd: "auto" },
  ],
  [
    "inset-block-start",
    ".a { inset-block-start: 0px } .b { inset-block-start: auto }",
    { insetBlockStart: "auto" },
  ],
  [
    "inset-block-end",
    ".a { inset-block-end: 0px } .b { inset-block-end: auto }",
    { insetBlockEnd: "auto" },
  ],
])("a written auto is kept: %s", (_, css, expected) => {
  expect(styleOf(css)).toStrictEqual(expected);
});
