import { memo, useContext, useEffect } from "react";
import { I18nManager, StyleSheet } from "react-native";

import { act, render, screen } from "@testing-library/react-native";
import { compile } from "react-native-css/compiler";
import { ScrollView } from "react-native-css/components/ScrollView";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";
import { colorScheme, styled } from "react-native-css/native";
import { VariableContext } from "react-native-css/native-internal";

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
  // The dashed style is still needed, so the border stays, under the later width and color
  [
    "border: var(--seven) dashed red; border-width: 2px; border-color: blue",
    { borderWidth: 2, borderStyle: "dashed", borderColor: "#00f" },
  ],
])("after another property, `%s`", (declarations, expected) => {
  const css = `.a { color: green; ${declarations} } .b { --seven: 7px }`;
  registerCSS(css, { inlineVariables: false });
  render(<View testID={testID} className="a b" />);
  expect(
    StyleSheet.flatten(screen.getByTestId(testID).props.style as object),
  ).toStrictEqual({ color: "#008000", ...expected });
});

test("the dark half of light-dark() holds only its own edge", () => {
  const rules = compile(
    ".a { border-left-color: var(--a); border-inline-start-color: green; border-inline-end-color: light-dark(rgb(var(--r) 0 0), blue); }",
    { inlineVariables: false },
  ).stylesheet().s?.[0]?.[1];
  expect(rules).toHaveLength(2);
  expect(JSON.stringify(rules?.[0]?.d)).not.toContain("borderLeftColor");
  expect(rules?.[1]?.d).toStrictEqual([{ borderEndColor: "blue" }]);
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

// start and end follow the element's direction, unless the app is right-to-left and React Native swaps left and right
describe.each<[string, Direction, "rtl" | "ltr", boolean]>([
  ["rtl in a left-to-right app", { rtl: false, swap: true }, "rtl", true],
  ["ltr in a left-to-right app", { rtl: false, swap: true }, "ltr", false],
  ["ltr in a right-to-left app", { rtl: true, swap: true }, "ltr", false],
  [
    "ltr in a right-to-left app that keeps left physical",
    { rtl: true, swap: false },
    "ltr",
    false,
  ],
  [
    "rtl in a right-to-left app that keeps left physical",
    { rtl: true, swap: false },
    "rtl",
    true,
  ],
])("an element reading %s", (_, app, value, leftIsEnd) => {
  // The physical side that is paddingInlineStart, and the one that isn't
  const [startSide, endSide] = leftIsEnd
    ? ["Right", "Left"]
    : ["Left", "Right"];

  test.each(["own", "parent's", "later rule's"])(
    "with the %s direction class",
    (source) => {
      setDirection(app);
      const padding = `.ps { padding-inline-start: 10px } .start { padding-${startSide.toLowerCase()}: 0 } .end { padding-${endSide.toLowerCase()}: 0 }`;
      const direction = `.dir { direction: ${value} }`;
      registerCSS(
        source === "later rule's"
          ? `${padding} ${direction}`
          : `${direction} ${padding}`,
      );

      const styleFor = (side: "start" | "end") => {
        const className = `ps ${side}`;
        const { unmount } = render(
          source === "parent's" ? (
            <View className="dir">
              <View testID={testID} className={className} />
            </View>
          ) : (
            <View testID={testID} className={`dir ${className}`} />
          ),
        );
        const style = StyleSheet.flatten(
          screen.getByTestId(testID).props.style as Style,
        ) as Style;
        unmount();
        delete style.direction;
        return style;
      };

      // Rendered twice, as the second use of a className takes the cached path
      for (let i = 0; i < 2; i++) {
        expect(styleFor("start")).toStrictEqual({
          [`padding${startSide}`]: 0,
        });
        expect(styleFor("end")).toStrictEqual({
          paddingInlineStart: 10,
          [`padding${endSide}`]: 0,
        });
      }
    },
  );
});

test.each([
  ["a plain", ""],
  // A press handler keeps the element off the cached className path
  ["a pressable", ".box:active { opacity: 0.5 }"],
])("%s element follows a change to its parent's direction", (_, extra) => {
  registerCSS(`
    .ltr { direction: ltr }
    .rtl { direction: rtl }
    .ps { padding-inline-start: 10px }
    .pl0 { padding-left: 0 }
    ${extra}
  `);
  let mounts = 0;
  function Child() {
    useEffect(() => {
      mounts++;
    }, []);
    return <View testID={testID} className="box ps pl0" />;
  }
  const tree = (parent: string) => (
    <View className={parent}>
      <Child />
    </View>
  );
  const style = () => screen.getByTestId(testID).props.style as unknown;

  // The second use of a className takes the cached path
  render(tree("ltr")).unmount();
  mounts = 0;
  const view = render(tree("ltr"));
  expect(style()).toStrictEqual({ paddingLeft: 0 });
  view.rerender(tree("rtl"));
  expect(style()).toStrictEqual({ paddingInlineStart: 10, paddingLeft: 0 });
  view.rerender(tree("ltr"));
  expect(style()).toStrictEqual({ paddingLeft: 0 });
  expect(mounts).toBe(1);
});

// React Native never gets a style from these, so the views stay in the app's direction
test.each([":root", "*"])("a direction on %s changes nothing", (selector) => {
  registerCSS(`
    ${selector} { direction: rtl }
    .ps { padding-inline-start: 10px }
    .pl0 { padding-left: 0 }
  `);
  render(<View testID={testID} className="ps pl0" />);
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    paddingLeft: 0,
  });
});

test.each([
  [
    "style ignores the content's",
    "ps pr0",
    "rtl",
    { paddingRight: 0, paddingInlineStart: 10 },
    undefined,
  ],
  ["content has its own", "ltr", "rtl ps pr0", undefined, { paddingRight: 0 }],
  [
    "content inherits the style's",
    "rtl",
    "ps pr0",
    undefined,
    { paddingRight: 0 },
  ],
])(
  "a ScrollView's direction: %s",
  (_, className, content, style, contentStyle) => {
    registerCSS(`
    .ltr { direction: ltr }
    .rtl { direction: rtl }
    .ps { padding-inline-start: 10px }
    .pr0 { padding-right: 0 }
  `);
    // Rendered twice, as the second use of a className can take a cached path
    for (let i = 0; i < 2; i++) {
      const { unmount } = render(
        <ScrollView
          testID={testID}
          className={className}
          contentContainerClassName={content}
        />,
      );
      const { props } = screen.getByTestId(testID);
      if (style) expect(props.style).toStrictEqual(style);
      if (contentStyle) {
        expect(props.contentContainerStyle).toMatchObject(contentStyle);
        expect(props.contentContainerStyle).not.toHaveProperty(
          "paddingInlineStart",
        );
      }
      unmount();
    }
  },
);

test("a corner follows the element's direction", () => {
  registerCSS(`
    .rtl { direction: rtl }
    .ss { border-start-start-radius: 10px }
    .tl { border-top-left-radius: 0 }
    .tr { border-top-right-radius: 0 }
  `);
  const { rerender } = render(<View testID={testID} className="rtl ss tl" />);
  const style = () => screen.getByTestId(testID).props.style as unknown;
  expect(style()).toStrictEqual({
    direction: "rtl",
    borderStartStartRadius: 10,
    borderTopLeftRadius: 0,
  });
  rerender(<View testID={testID} className="rtl ss tr" />);
  expect(style()).toStrictEqual({ direction: "rtl", borderTopRightRadius: 0 });
});

test.each([
  ["an unrelated property", "margin-inline: var(--two); color: red"],
  ["a block side", "margin-block: var(--two); margin-top: 5px"],
  ["a block start", "padding: var(--two); padding-block-start: 5px"],
])("%s after a split shorthand doesn't follow the direction", (_, body) => {
  registerCSS(
    `.rtl { direction: rtl }
     .ltr { direction: ltr }
     .a { --two: 1px 2px; ${body} }`,
    { inlineVariables: false },
  );
  const tree = (direction: string) => (
    <View className={direction}>
      <View testID={testID} className="a" />
    </View>
  );
  render(tree("ltr"));
  const style = () => screen.getByTestId(testID).props.style as unknown;
  const before = style();
  screen.rerender(tree("rtl"));
  expect(style()).toBe(before);
});

test("a direction under a media query is followed as the query changes", () => {
  registerCSS(`
    @media (prefers-color-scheme: dark) { .rtl { direction: rtl } }
    .ps { padding-inline-start: 10px }
    .pl0 { padding-left: 0 }
  `);
  act(() => {
    colorScheme.set("light");
  });
  render(
    <View className="rtl">
      <View testID={testID} className="ps pl0" />
    </View>,
  );
  const style = () => screen.getByTestId(testID).props.style as unknown;

  expect(style()).toStrictEqual({ paddingLeft: 0 });
  act(() => {
    colorScheme.set("dark");
  });
  expect(style()).toStrictEqual({ paddingInlineStart: 10, paddingLeft: 0 });
  act(() => {
    colorScheme.set("light");
  });
  expect(style()).toStrictEqual({ paddingLeft: 0 });
});

test("an !important edge follows the direction over a normal one", () => {
  registerCSS(`
    .rtl { direction: rtl }
    .ps { padding-inline-start: 10px }
    .pl0 { padding-left: 0 !important }
    .pr0 { padding-right: 0 !important }
  `);
  const styleFor = (className: string) => {
    const { unmount } = render(<View testID={testID} className={className} />);
    const style = StyleSheet.flatten(
      screen.getByTestId(testID).props.style as Style,
    );
    unmount();
    return style;
  };

  expect(styleFor("rtl ps pl0")).toStrictEqual({
    direction: "rtl",
    paddingInlineStart: 10,
    paddingLeft: 0,
  });
  expect(styleFor("rtl ps pr0")).toStrictEqual({
    direction: "rtl",
    paddingRight: 0,
  });
});

test("a side after a shorthand split at runtime follows the direction", () => {
  registerCSS(
    `.rtl { direction: rtl }
     .ltr { direction: ltr }
     .a { --two: 1px 2px; margin-inline: var(--two); margin-left: 3px }`,
    { inlineVariables: false },
  );
  const tree = (direction: string) => (
    <View className={direction}>
      <View testID={testID} className="a" />
    </View>
  );
  render(tree("rtl"));
  const style = () =>
    StyleSheet.flatten(screen.getByTestId(testID).props.style as object);

  expect(style()).toStrictEqual({ marginInlineStart: 1, marginLeft: 3 });

  screen.rerender(tree("ltr"));
  expect(style()).toStrictEqual({ marginInlineEnd: 2, marginLeft: 3 });
});

describe("an inline direction", () => {
  const css = `
    .rtl { direction: rtl }
    .rtl-important { direction: rtl !important }
    .ps { padding-inline-start: 10px }
    .pl0 { padding-left: 0 }
  `;
  const ltrStyle = { paddingLeft: 0 };
  const rtlStyle = { paddingInlineStart: 10, paddingLeft: 0 };
  const style = () =>
    StyleSheet.flatten(screen.getByTestId(testID).props.style as Style);

  test.each([
    ["wins over the element's class", "rtl", "ltr", ltrStyle],
    ["loses to an !important class", "rtl-important", "ltr", rtlStyle],
    ["counts without a class", "", "rtl", rtlStyle],
    ["without a value clears the class's", "rtl", undefined, ltrStyle],
  ] as const)("%s", (_name, className, direction, expected) => {
    registerCSS(css);
    // Rendered twice, as the second use of a className takes the cached path
    for (let i = 0; i < 2; i++) {
      const { unmount } = render(
        <View
          testID={testID}
          className={`${className} ps pl0`}
          style={{ direction }}
        />,
      );
      const { direction: _, ...edges } = style() as Style;
      expect(edges).toStrictEqual(expected);
      unmount();
    }
  });

  test.each([
    ["an unstyled parent", undefined],
    ["a parent with a class", "p"],
  ])("reaches the children of %s without remounting them", (_, className) => {
    registerCSS(`${css} .p { opacity: 1 }`);
    let mounts = 0;
    let renders = 0;
    const Child = memo(function Child() {
      useEffect(() => {
        mounts++;
      }, []);
      renders++;
      return <View testID={testID} className="ps pl0" />;
    });
    const child = <Child />;
    const tree = (direction?: "ltr" | "rtl") => (
      <View className="rtl">
        <View className={className} style={{ direction }}>
          {child}
        </View>
      </View>
    );

    render(tree("ltr"));
    expect(style()).toStrictEqual(ltrStyle);
    screen.rerender(tree());
    expect(style()).toStrictEqual(rtlStyle);
    screen.rerender(tree("ltr"));
    expect(style()).toStrictEqual(ltrStyle);
    expect(mounts).toBe(1);
    expect(renders).toBe(1);
  });

  test("remounts the children only the first time it's added after mounting", () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => undefined);
    registerCSS(css);
    let mounts = 0;
    function Child() {
      useEffect(() => {
        mounts++;
      }, []);
      return <View testID={testID} className="ps pl0" />;
    }
    const tree = (inline: object) => (
      <View style={inline}>
        <Child />
      </View>
    );

    render(tree({}));
    screen.rerender(tree({ direction: "rtl" }));
    expect(style()).toStrictEqual(rtlStyle);
    expect(mounts).toBe(2);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]?.[0]).toContain("inline style added a direction");

    screen.rerender(tree({}));
    expect(style()).toStrictEqual(ltrStyle);
    screen.rerender(tree({ direction: "rtl" }));
    expect(style()).toStrictEqual(rtlStyle);
    expect(mounts).toBe(2);
    log.mockRestore();
  });
});

test("will-change-variable lets an inline direction come later without remounting the children", () => {
  registerCSS(".ps { padding-inline-start: 10px } .pl0 { padding-left: 0 }");
  let mounts = 0;
  function Child() {
    useEffect(() => {
      mounts++;
    }, []);
    return <View testID={testID} className="ps pl0" />;
  }
  const tree = (inline: object) => (
    <View className="will-change-variable" style={inline}>
      <Child />
    </View>
  );

  render(tree({}));
  screen.rerender(tree({ direction: "rtl" }));
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    paddingInlineStart: 10,
    paddingLeft: 0,
  });
  expect(mounts).toBe(1);
});

test.each([undefined, false] as const)(
  "a direction from a variable reaches the element and its children (inlined: %s)",
  (inlineVariables) => {
    registerCSS(
      `
        .rtl { direction: rtl }
        .dir { --dir: ltr; direction: var(--dir) }
        .other { --dir: rtl }
        .reset { direction: unset }
        .ps { padding-inline-start: 10px }
        .pl0 { padding-left: 0 }
      `,
      { inlineVariables },
    );
    const edges = (parent: string, own: string) => {
      const { unmount } = render(
        <View className="rtl">
          <View className={parent}>
            <View testID={testID} className={`${own} ps pl0`} />
          </View>
        </View>,
      );
      const { direction: _, ...rest } = StyleSheet.flatten(
        screen.getByTestId(testID).props.style as Style,
      ) as Style;
      unmount();
      return rest;
    };
    const ltr = { paddingLeft: 0 };
    const rtl = { paddingInlineStart: 10, paddingLeft: 0 };

    // Rendered twice, as the second use of a className can take the cached path
    for (let i = 0; i < 2; i++) {
      expect(edges("", "dir")).toStrictEqual(ltr);
      expect(edges("dir", "")).toStrictEqual(ltr);
      expect(edges("dir", "other")).toStrictEqual(ltr);
      expect(edges("dir reset", "")).toStrictEqual(rtl);
      expect(edges("dir", "reset")).toStrictEqual(ltr);
      expect(edges("", "dir reset")).toStrictEqual(rtl);
    }
  },
);

const startEdges = `
  .rtl { direction: rtl }
  .ps { padding-inline-start: 10px }
  .pl0 { padding-left: 0 }
`;
const ltrEdges = { paddingLeft: 0 };
const rtlEdges = { paddingInlineStart: 10, paddingLeft: 0 };

function edgesOf(style: Style | Style[]) {
  const { direction: _, ...rest } = StyleSheet.flatten(style) as Style;
  return rest;
}

test("a direction from a variable resolves for the children as it does for the element", () => {
  registerCSS(
    `${startEdges}
      @property --own { syntax: "*"; inherits: false }
      * { --all: ltr }
      .own { --own: ltr }
      .all { --all: rtl }
      .dir-own { direction: var(--own) }
      .dir-all { direction: var(--all) }
      .ref { --a: 1px; --b: var(--a); --c: ltr }
      .dir-ref { direction: var(--b) }
      .a2 { --a: 2px; width: var(--b) }
    `,
    { inlineVariables: false },
  );
  const childStyle = (parent: string, own: string, child: string) => {
    const { unmount } = render(
      <View className="rtl">
        <View className={parent}>
          <View className={own}>
            <View testID={testID} className={child} />
          </View>
        </View>
      </View>,
    );
    const style = screen.getByTestId(testID).props.style as Style;
    unmount();
    return style;
  };

  // The element doesn't inherit --own, and * declares --all on it
  expect(childStyle("own", "dir-own", "ps pl0")).toStrictEqual(rtlEdges);
  expect(childStyle("all", "dir-all", "ps pl0")).toStrictEqual(ltrEdges);
  // Reading a variable for the direction leaves it as it was for the children
  expect(childStyle("ref", "dir-ref", "a2")).toStrictEqual(
    childStyle("ref", "", "a2"),
  );
});

test("the last direction in a rule wins", () => {
  registerCSS(
    `${startEdges}
      .x { --a: rtl; --b: ltr; direction: var(--a); direction: var(--b) }
    `,
    { inlineVariables: false },
  );
  render(<View testID={testID} className="x ps pl0" />);
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    direction: "ltr",
    ...ltrEdges,
  });
});

test.each([
  ["a class", { contentContainerClassName: "reset ps pl0" }],
  [
    "an inline style",
    {
      contentContainerClassName: "ps pl0",
      contentContainerStyle: { direction: undefined },
    },
  ],
] as const)(
  "content whose direction is unset by %s inherits it from the outer style",
  (_, props) => {
    registerCSS(`${startEdges} .reset { direction: unset }`);
    render(
      <ScrollView testID="scroll" className="rtl" {...props}>
        <View testID={testID} className="ps pl0" />
      </ScrollView>,
    );
    expect(
      edgesOf(
        screen.getByTestId("scroll").props.contentContainerStyle as Style,
      ),
    ).toMatchObject(rtlEdges);
    expect(screen.getByTestId(testID).props.style).toStrictEqual(rtlEdges);
  },
);

test("an invalid direction is inherited, as in React Native", () => {
  registerCSS(
    `${startEdges} .invalid { --dir: sideways; direction: var(--dir) }`,
    { inlineVariables: false },
  );
  for (const props of [
    { className: "invalid ps pl0" },
    { className: "ps pl0", style: { direction: "toString" as "ltr" } },
  ]) {
    const { unmount } = render(
      <View className="rtl">
        <View testID="parent" {...props}>
          <View testID={testID} className="ps pl0" />
        </View>
      </View>,
    );
    expect(
      edgesOf(screen.getByTestId("parent").props.style as Style),
    ).toStrictEqual(rtlEdges);
    expect(screen.getByTestId(testID).props.style).toStrictEqual(rtlEdges);
    unmount();
  }
});

test("a direction from a variable doesn't rerender the children when nothing they inherit changes", () => {
  registerCSS(`.dir { --dir: rtl; direction: var(--dir) }`, {
    inlineVariables: false,
  });
  let renders = 0;
  const Child = memo(function Child() {
    useContext(VariableContext);
    renders++;
    return null;
  });
  const child = <Child />;

  render(<View className="dir">{child}</View>);
  screen.rerender(<View className="dir unknown">{child}</View>);
  expect(renders).toBe(1);
});
