import { I18nManager, PlatformColor, StyleSheet } from "react-native";

import { render, screen } from "@testing-library/react-native";
import { vars } from "react-native-css";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";

const root = `:root {
  --one: 3px;
  --two: 1px 2px;
  --three: 1px 2px 3px;
  --four: 1px 2px 3px 4px;
  --five: 1px 2px 3px 4px 5px;
}`;

function styleOf(
  css: string,
  className = "a",
  props: Record<string, unknown> = {},
) {
  registerCSS(`${root} ${css}`, { inlineVariables: false });
  render(<View testID={testID} className={className} {...props} />);
  const style: unknown = screen.getByTestId(testID).props.style;
  screen.unmount();
  return style;
}

function box(name: string, values: readonly unknown[], suffix = "") {
  return {
    [`${name}Top${suffix}`]: values[0],
    [`${name}Right${suffix}`]: values[1],
    [`${name}Bottom${suffix}`]: values[2],
    [`${name}Left${suffix}`]: values[3],
  };
}

function corners(values: readonly unknown[]) {
  return {
    borderTopLeftRadius: values[0],
    borderTopRightRadius: values[1],
    borderBottomRightRadius: values[2],
    borderBottomLeftRadius: values[3],
  };
}

test.each([
  ["two", [1, 2, 1, 2]],
  ["three", [1, 2, 3, 2]],
  ["four", [1, 2, 3, 4]],
] as const)("%s values go around the box", (name, values) => {
  const style = (property: string) =>
    styleOf(`.a { ${property}: var(--${name}) }`);

  expect(style("padding")).toStrictEqual(box("padding", values));
  expect(style("margin")).toStrictEqual(box("margin", values));
  expect(style("border-width")).toStrictEqual(box("border", values, "Width"));
  expect(style("border-radius")).toStrictEqual(corners(values));
  expect(style("inset")).toStrictEqual({
    top: values[0],
    right: values[1],
    bottom: values[2],
    left: values[3],
  });
});

test.each([
  ["padding-inline", "paddingInlineStart", "paddingInlineEnd"],
  ["padding-block", "paddingBlockStart", "paddingBlockEnd"],
  ["margin-inline", "marginInlineStart", "marginInlineEnd"],
  ["margin-block", "marginBlockStart", "marginBlockEnd"],
  ["inset-inline", "insetInlineStart", "insetInlineEnd"],
  ["inset-block", "insetBlockStart", "insetBlockEnd"],
  ["gap", "rowGap", "columnGap"],
])("%s takes two values", (property, start, end) => {
  expect(styleOf(`.a { ${property}: var(--two) }`)).toStrictEqual({
    [start]: 1,
    [end]: 2,
  });
  // More than it takes draws nothing
  expect(styleOf(`.a { ${property}: var(--three) }`)).toStrictEqual({});
});

test("values written beside a variable are split too", () => {
  expect(
    styleOf(`.a { padding: 0px 0px 0px var(--one); margin: var(--one) auto }`),
  ).toStrictEqual({
    ...box("padding", [0, 0, 0, 3]),
    ...box("margin", [3, "auto", 3, "auto"]),
  });
});

test.each([
  "padding: var(--one) var(--unset)",
  "padding: 0px 0px 0px var(--unset)",
  "padding: var(--unset) var(--two)",
  "padding: env(safe-area-inset-top) 2px",
  "padding: calc(1px + 1deg) 2px",
  "--nested: var(--unset) 2px; padding: var(--nested)",
  "--nested: var(--unset) 2px; padding: var(--nested) 1px",
  "padding: var(--unset, 1px var(--unset)) 2px",
])("a missing value sets nothing, but still replaces: %s", (css) => {
  expect(styleOf(`.a { ${css} }`)).toStrictEqual({});
  for (const earlier of [
    "padding: 9px",
    "padding-left: 9px",
    "padding: 8px 9px",
    "padding: var(--two)",
  ]) {
    expect(styleOf(`.a { ${earlier}; ${css} }`)).toStrictEqual({});
    expect(styleOf(`.b { ${earlier} } .a { ${css} }`, "a b")).toStrictEqual({});
  }
});

test("a missing value in a keyframe", () => {
  registerCSS(
    `${root} @keyframes grow { to { padding: var(--one) var(--unset) } }
     .a { animation: grow 1s }`,
    { inlineVariables: false },
  );
  render(<View testID={testID} className="a" />);
  expect(screen.getByTestId(testID).props.jestInlineStyle).toMatchObject({
    animationName: [{ to: {} }],
  });
});

test("a value the compiler can't read doesn't move the others", () => {
  expect(
    styleOf(`.a { color: red; padding: var(--one) 1ch 2px }`),
  ).toStrictEqual({ color: "#f00" });
});

test("equal values stay on the shorthand", () => {
  expect(
    styleOf(
      `.a { --same: 4px 4px; padding-inline: var(--same); margin: var(--same) }`,
    ),
  ).toStrictEqual({ paddingHorizontal: 4, margin: 4 });
});

test("a component's own prop isn't split", () => {
  registerCSS(
    `${root} .a { @nativeMapping { padding: gap; } padding: var(--two) }`,
    { inlineVariables: false },
  );
  render(<View testID={testID} className="a" />);
  expect(screen.getByTestId(testID).props).toHaveProperty("gap", [1, 2]);
});

test("auto keeps its side", () => {
  expect(
    styleOf(`.a { margin-inline: auto var(--one); inset: auto var(--one) }`),
  ).toStrictEqual({
    marginInlineStart: "auto",
    marginInlineEnd: 3,
    top: "auto",
    right: 3,
    bottom: "auto",
    left: 3,
  });

  expect(styleOf(`.a { margin: var(--unset, auto) }`)).toStrictEqual({
    margin: "auto",
  });
});

test("percentages and colours", () => {
  expect(styleOf(`.a { --pct: 10% 20%; margin: var(--pct) }`)).toStrictEqual(
    box("margin", ["10%", "20%", "10%", "20%"]),
  );

  expect(
    styleOf(`.a { --colors: green blue; border-color: var(--colors) }`),
  ).toStrictEqual(box("border", ["green", "blue", "green", "blue"], "Color"));

  const label = PlatformColor("label") as unknown as string;
  expect(
    styleOf(
      `.a { --platform: platformColor(label); border-color: var(--platform) red }`,
    ),
  ).toStrictEqual(box("border", [label, "red", label, "red"], "Color"));
});

test("a colour with a slash before its alpha", () => {
  const color = "rgb(255 0 0 / 0.5)";
  const expected = box("border", [color, "blue", color, "blue"], "Color");
  expect(
    styleOf(`.a { --red: 255; border-color: rgb(var(--red) 0 0 / 0.5) blue }`),
  ).toStrictEqual(expected);
  expect(
    StyleSheet.flatten(
      styleOf(`.a { border-color: var(--c) blue }`, "a", {
        style: vars({ "--c": color }),
      }) as object,
    ),
  ).toStrictEqual(expected);
});

test("a single value stays on the shorthand", () => {
  expect(
    styleOf(
      `.a { --c: red; padding: var(--one); border-color: var(--c); gap: var(--one) }`,
    ),
  ).toStrictEqual({ padding: 3, borderColor: "red", gap: 3 });
});

test.each([
  "padding: var(--five)",
  "border-radius: 1px / var(--one)",
  "border-radius: var(--one) / var(--one)",
  "--ratio: 0 / 0; border-radius: var(--ratio) var(--one)",
])("%s draws nothing", (declaration) => {
  expect(styleOf(`.a { ${declaration} }`)).toStrictEqual({});
  // Like any value that can't be drawn, it still replaces an earlier one
  expect(
    styleOf(
      `.b { padding: 5px; border-radius: 5px } .a { ${declaration} }`,
      "a b",
    ),
  ).not.toHaveProperty(
    declaration.startsWith("padding") ? "padding" : "borderRadius",
  );
});

// For each family: the property, a later class's declarations that reach its left or first side, what that side
// splits to, and the keys React Native reads for it, narrowest first
const families = [
  [
    "padding",
    ["padding", "padding-left", "padding-inline"],
    2,
    ["paddingLeft", "paddingInlineStart", "paddingHorizontal", "padding"],
  ],
  [
    "margin",
    ["margin", "margin-left", "margin-inline"],
    2,
    ["marginLeft", "marginInlineStart", "marginInline", "margin"],
  ],
  [
    "inset",
    ["inset", "left", "inset-inline"],
    2,
    ["left", "insetInlineStart", "insetInline", "inset"],
  ],
  ["gap", ["gap", "row-gap"], 1, ["rowGap", "gap"]],
  [
    "border-radius",
    ["border-radius", "border-top-left-radius"],
    1,
    ["borderTopLeftRadius", "borderRadius"],
  ],
  [
    "border-width",
    ["border-width", "border-left-width"],
    2,
    ["borderLeftWidth", "borderWidth"],
  ],
  [
    "border-color",
    ["border-color", "border-left-color"],
    "blue",
    ["borderLeftColor", "borderColor"],
  ],
] as const;

describe.each(families)("%s", (property, later, split, keys) => {
  const color = property === "border-color";
  const vars = color ? "--v: green blue" : "--v: 1px 2px";
  const [value, expected] = color ? ["red", "#f00"] : ["5px", 5];
  const rule = `.a { ${vars}; ${property}: var(--v) }`;
  const side = later[1];

  const read = (css: string, className?: string) => {
    // !important makes the style a list of layers
    const style = StyleSheet.flatten(
      styleOf(css, className) as object,
    ) as Record<string, unknown>;
    return keys.map((key) => style[key]).find((found) => found !== undefined);
  };

  test.each(later)("a later class's %s wins", (declaration) => {
    for (const important of ["", "!important"]) {
      const css = `${rule} .b { ${declaration}: ${value} ${important} }`;
      expect(read(css, "a b")).toBe(expected);
    }
  });

  test.each(later)("a later %s in the same rule wins", (declaration) => {
    const css = `.a { ${vars}; ${property}: var(--v); ${declaration}: ${value} }`;
    expect(read(css)).toBe(expected);
  });

  test("it replaces an earlier side", () => {
    expect(read(`.b { ${side}: ${value} } ${rule}`, "a b")).toBe(split);
    expect(
      read(`.a { ${vars}; ${side}: ${value}; ${property}: var(--v) }`),
    ).toBe(split);
    expect(
      read(
        `.b { ${side}: ${value} } .a { ${vars}; ${property}: var(--v) !important }`,
        "a b",
      ),
    ).toBe(split);
  });

  test("an !important split wins over a later class", () => {
    const css = `.a { ${vars}; ${property}: var(--v) !important } .b { ${side}: ${value} }`;
    expect(read(css, "a b")).toBe(split);
  });
});

test("inline start and end follow the logical keys right-to-left", () => {
  I18nManager.isRTL = true;
  try {
    expect(styleOf(`.a { padding-inline: var(--two) }`)).toStrictEqual({
      paddingInlineStart: 1,
      paddingInlineEnd: 2,
    });
  } finally {
    I18nManager.isRTL = false;
  }
});

test("a later side in the same rule keeps its value", () => {
  expect(
    styleOf(`.a { color: red; padding: var(--two); padding-left: 5px }`),
  ).toStrictEqual({ color: "#f00", ...box("padding", [1, 2, 1, 5]) });
});

// Which side start is depends on the element's direction, so both have to stay
test.each(["gap: var(--one) 2px", "padding: var(--two)"])(
  "%s leaves other sides of its rule alone",
  (shorthand) => {
    const css = (later: string) =>
      `.a { --ten: 10px; --five: 5px; ${shorthand}; ${later} } .b { direction: rtl }`;
    const start = "padding-inline-start: var(--ten)";
    const left = "padding-left: var(--five)";

    for (const later of [`${start}; ${left}`, `${left}; ${start}`]) {
      expect(styleOf(css(later), "a b")).toMatchObject({
        paddingInlineStart: 10,
        paddingLeft: 5,
      });
    }
    expect(
      styleOf(
        `.a { --ten: 10px; --five: 5px; ${start}; gap: var(--one) 2px; ${left} }`,
      ),
    ).toStrictEqual({
      rowGap: 3,
      columnGap: 2,
      paddingInlineStart: 10,
      paddingLeft: 5,
    });
  },
);

test("a split shorthand in a keyframe", () => {
  registerCSS(
    `${root} @keyframes grow { to { padding: var(--two); padding-left: 5px } }
     .a { animation: grow 1s }`,
    { inlineVariables: false },
  );
  render(<View testID={testID} className="a" />);

  // Reanimated's mock keeps the animation apart from the style
  expect(screen.getByTestId(testID).props.jestInlineStyle).toMatchObject({
    animationName: [{ to: box("padding", [1, 2, 1, 5]) }],
  });
});

test("a split shorthand replaces an earlier logical side of its rule", () => {
  expect(
    styleOf(
      `.a { color: red; padding-inline-start: 5px; padding: var(--two) }`,
    ),
  ).toStrictEqual({ color: "#f00", ...box("padding", [1, 2, 1, 2]) });
});
