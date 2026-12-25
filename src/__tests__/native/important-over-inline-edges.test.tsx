import { I18nManager, StyleSheet } from "react-native";

import { render, screen } from "@testing-library/react-native";
import { Pressable } from "react-native-css/components/Pressable";
import { ScrollView } from "react-native-css/components/ScrollView";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";
import { styled } from "react-native-css/native";

type Payload = Record<string, unknown> | null;
interface Styled {
  style: unknown;
}

// React Native has no types for these
const { create, diff } = jest.requireActual<{
  create: (props: Styled, attributes: Styled) => Payload;
  diff: (before: Styled, after: Styled, attributes: Styled) => Payload;
}>(
  "react-native/Libraries/ReactNative/ReactFabricPublicInstance/ReactNativeAttributePayload",
);
const attributes: Styled = {
  style: jest.requireActual<{ default: unknown }>(
    "react-native/Libraries/Components/View/ReactNativeStyleAttributes",
  ).default,
};

const CSS = `
.px-0\\! { padding-inline: 0 !important; }
.px-4 { padding-inline: 16px; }
.pl-0\\! { padding-left: 0 !important; }
.pl-4 { padding-left: 16px; }
.pr-2\\! { padding-right: 2px !important; }
.py-0\\! { padding-block: 0 !important; }
.p-0\\! { padding: 0 !important; }
.m-0\\! { margin: 0 !important; }
.ms-0\\! { margin-inline-start: 0 !important; }
.inset-0\\! { inset: 0 !important; }
.border-0\\! { border-width: 0 !important; }
.border-red\\! { border-color: red !important; }
.border-y-red\\! { border-block-color: red !important; }
.border-t-red\\! { border-top-color: red !important; }
.border-bs-red\\! { border-block-start-color: red !important; }
.border-b-blue\\! { border-bottom-color: blue !important; }
.rtl { direction: rtl; }
.border-x-red\\! { border-inline-color: red !important; }
.rounded-t-0\\! { border-top-left-radius: 0 !important; border-top-right-radius: 0 !important; }
.opacity\\! { opacity: 0.5 !important; }
.rounded-none\\! { border-radius: 0 !important; }
.gap-0\\! { gap: 0 !important; }
.px-var\\! { padding-inline: var(--space) !important; }
.space { --space: 4px; }
`;

beforeEach(() => registerCSS(CSS));

afterEach(() => {
  I18nManager.isRTL = false;
  I18nManager.doLeftAndRightSwapInRTL = true;
});

function styleOf(element: React.ReactElement, prop = "style") {
  render(element);
  return StyleSheet.flatten(screen.getByTestId(testID).props[prop]) as object;
}

test.each<[string, object, object]>([
  ["px-0!", { paddingLeft: 10 }, { paddingHorizontal: 0 }],
  ["px-4 px-0!", { paddingRight: 10 }, { paddingHorizontal: 0 }],
  ["p-0!", { paddingLeft: 10 }, { padding: 0 }],
  ["p-0!", { paddingHorizontal: 10 }, { padding: 0 }],
  ["pl-0!", { paddingLeft: 10 }, { paddingLeft: 0 }],
  ["px-0!", { paddingTop: 10 }, { paddingTop: 10, paddingHorizontal: 0 }],
  // A wider inline key already loses to a narrower one
  [
    "pl-0!",
    { paddingHorizontal: 10 },
    { paddingHorizontal: 10, paddingLeft: 0 },
  ],
  [
    "px-0! pr-2!",
    { paddingLeft: 10 },
    { paddingHorizontal: 0, paddingRight: 2 },
  ],
  ["px-var! space", { paddingLeft: 10 }, { paddingHorizontal: 4 }],
  ["border-0!", { borderLeftWidth: 1 }, { borderWidth: 0 }],
  ["border-red!", { borderTopColor: "blue" }, { borderColor: "#f00" }],
  ["rounded-none!", { borderTopLeftRadius: 8 }, { borderRadius: 0 }],
  ["gap-0!", { columnGap: 8 }, { gap: 0 }],
  ["inset-0!", { left: 8 }, { inset: 0 }],
  ["m-0!", { marginTop: 8 }, { margin: 0 }],
  // Names only a hand-written style uses
  [
    "px-0!",
    { paddingStart: 1, paddingEnd: 2, paddingInline: 3 },
    { paddingHorizontal: 0 },
  ],
  ["py-0!", { paddingBlock: 1 }, { paddingVertical: 0 }],
  [
    "m-0!",
    { marginHorizontal: 1, marginVertical: 2, marginStart: 3, marginEnd: 4 },
    { margin: 0 },
  ],
  [
    "ms-0!",
    { marginStart: 1, marginEnd: 2 },
    { marginEnd: 2, marginInlineStart: 0 },
  ],
  ["inset-0!", { start: 1, end: 2 }, { inset: 0 }],
  ["border-0!", { borderStartWidth: 1, borderTopWidth: 2 }, { borderWidth: 0 }],
  ["border-red!", { borderBlockColor: "blue" }, { borderColor: "#f00" }],
  [
    "border-y-red!",
    { borderBlockColor: "blue" },
    { borderTopColor: "#f00", borderBottomColor: "#f00" },
  ],
  [
    "border-bs-red! border-b-blue!",
    { borderBlockColor: "green" },
    { borderBlockStartColor: "#f00", borderBottomColor: "#00f" },
  ],
  // Both sides are covered, whichever one is start
  [
    "border-x-red!",
    { borderLeftColor: "blue" },
    { borderStartColor: "#f00", borderEndColor: "#f00" },
  ],
  [
    "rounded-t-0!",
    { borderTopStartRadius: 8 },
    { borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  ],
  // The bottom edge still needs it
  [
    "border-t-red!",
    { borderBlockColor: "blue" },
    { borderBlockColor: "blue", borderTopColor: "#f00" },
  ],
  [
    "rounded-none!",
    {
      borderTopStartRadius: 1,
      borderTopEndRadius: 2,
      borderBottomStartRadius: 3,
      borderBottomEndRadius: 4,
    },
    { borderRadius: 0 },
  ],
])("%s over an inline %p", (className, inline, expected) => {
  const copy = { ...inline };

  const style = styleOf(
    <View testID={testID} className={className} style={inline} />,
  );

  expect(style).toStrictEqual(expected);
  expect(inline).toStrictEqual(copy);
});

test("only the layer that loses a key is copied", () => {
  const kept = { paddingTop: 5 };
  const inline = [{ paddingLeft: 10, opacity: 1 }, [kept]];

  render(<View testID={testID} className="px-0!" style={inline} />);

  const style = screen.getByTestId(testID).props.style as unknown[][];
  expect(style).toStrictEqual([
    { opacity: 1 },
    [{ paddingTop: 5 }],
    { paddingHorizontal: 0 },
  ]);
  expect(style[1]?.[0]).toBe(kept);
  expect(inline).toStrictEqual([
    { paddingLeft: 10, opacity: 1 },
    [{ paddingTop: 5 }],
  ]);
});

/** What the native view holds after React Native sends it an update */
function update(held: object, payload: object | null) {
  return Object.fromEntries(
    Object.entries({ ...held, ...payload }).filter(
      ([, value]) => value !== null && value !== undefined,
    ),
  );
}

// React Native sends an update by comparing the old layers with the new ones
test.each<[string, object]>([
  ["an object", { paddingLeft: 10, borderTopColor: "blue" }],
  ["an array", [{ paddingLeft: 10 }, { borderBlockColor: "blue" }]],
])(
  "the native view follows !important classes toggled over %s",
  (_, inline) => {
    const single = ["px-4", "px-0!", "opacity!", "border-y-red!"];
    const classNames = [
      "",
      ...single,
      ...single.flatMap((a, i) => single.slice(i + 1).map((b) => `${a} ${b}`)),
    ];
    const element = (className: string) => (
      <View testID={testID} className={className} style={inline} />
    );
    const style = () => ({
      style: screen.getByTestId(testID).props.style as unknown,
    });

    for (const from of classNames) {
      for (const to of classNames) {
        const { rerender, unmount } = render(element(from));
        const before = style();
        rerender(element(to));
        const after = style();
        unmount();

        expect([
          from,
          to,
          update(
            update({}, create(before, attributes)),
            diff(before, after, attributes),
          ),
        ]).toStrictEqual([from, to, update({}, create(after, attributes))]);
      }
    }
  },
);

test.each(["to-string", "constructor"])(
  "an !important style may hold a key named like an object's own, such as %s",
  (key) => {
    registerCSS(`.x { -rn-native-mapping: &.${key}; color: red !important; }`);
    const inline = { paddingLeft: 10 };

    render(<View testID={testID} className="x" style={inline} />);

    const style = screen.getByTestId(testID).props.style as unknown[];
    expect(style[0]).toBe(inline);
  },
);

test("an !important value for a prop that isn't a style", () => {
  registerCSS(`.x { -rn-native-mapping: tint; color: red !important; }`);
  const Component = styled(
    (props: Record<string, unknown>) => <View testID={testID} {...props} />,
    { className: { target: "tint" } } as never,
  ) as React.ComponentType<Record<string, unknown>>;
  const inline = { borderBlockColor: "blue" };

  render(<Component className="x" tint={inline} />);

  expect(screen.getByTestId(testID).props.tint).toStrictEqual([inline, "#f00"]);
});

test("the !important style is not edited for an element that shares it", () => {
  render(
    <>
      <View testID="one" className="px-0!" style={{ paddingLeft: 10 }} />
      <View testID="two" className="px-0!" style={{ opacity: 1 }} />
    </>,
  );

  expect(screen.getByTestId("two").props.style).toStrictEqual([
    { opacity: 1 },
    { paddingHorizontal: 0 },
  ]);
});

test.each<[string, object, object]>([
  ["pl-4", { paddingHorizontal: 0 }, { paddingLeft: 16, paddingHorizontal: 0 }],
  ["px-4", { paddingLeft: 10 }, { paddingHorizontal: 16, paddingLeft: 10 }],
])(
  "without !important, %s and an inline %p are as React Native ranks them",
  (className, inline, expected) => {
    expect(
      styleOf(<View testID={testID} className={className} style={inline} />),
    ).toStrictEqual(expected);
  },
);

// Without the swap, left is start or end by the element's own direction, which only React Native knows
test.each<[string, boolean, boolean, object]>([
  ["left-to-right", false, true, { paddingStart: 1, paddingEnd: 2 }],
  ["right-to-left, swapped", true, true, { paddingEnd: 2 }],
  [
    "right-to-left, not swapped",
    true,
    false,
    { paddingStart: 1, paddingEnd: 2 },
  ],
])("pl-0! over an inline start and end, %s", (_, isRTL, swap, kept) => {
  I18nManager.isRTL = isRTL;
  I18nManager.doLeftAndRightSwapInRTL = swap;
  const inline = { paddingStart: 1, paddingEnd: 2 };

  expect(
    styleOf(<View testID={testID} className="pl-0!" style={inline} />),
  ).toStrictEqual({ ...kept, paddingLeft: 0 });
});

test.each(["inline", "class", "parent"])(
  "pl-0! keeps the right padding an inline paddingStart sets, with rtl from its %s",
  (source) => {
    const rtl = { direction: "rtl" } as const;
    render(
      <View style={source === "parent" ? rtl : undefined}>
        <View
          testID={testID}
          className={source === "class" ? "rtl pl-0!" : "pl-0!"}
          style={{ ...(source === "inline" && rtl), paddingStart: 10 }}
        />
      </View>,
    );

    expect(
      StyleSheet.flatten(screen.getByTestId(testID).props.style),
    ).toMatchObject({ paddingLeft: 0, paddingStart: 10 });
  },
);

test("a Pressable's callback style", () => {
  const style = styleOf(
    <Pressable
      testID={testID}
      className="px-0!"
      style={() => ({ paddingLeft: 10 })}
    />,
  );

  expect(style).toStrictEqual({ paddingHorizontal: 0 });
});

test("a Pressable's callback style over a class", () => {
  const style = styleOf(
    <Pressable
      testID={testID}
      className="px-4 px-0!"
      style={() => ({ paddingLeft: 10 })}
    />,
  );

  expect(style).toStrictEqual({ paddingHorizontal: 0 });
});

test("contentContainerClassName over contentContainerStyle", () => {
  const style = styleOf(
    <ScrollView
      testID={testID}
      contentContainerClassName="px-0!"
      contentContainerStyle={{ paddingLeft: 10 }}
    />,
    "contentContainerStyle",
  );

  expect(style).toStrictEqual({ paddingHorizontal: 0 });
});

test.each([
  ["a prop name", { className: "style" }, "style"],
  ["a string", { className: { target: "style" } }, "style"],
  [
    "a path",
    { className: { target: ["contentContainerStyle"] } },
    "contentContainerStyle",
  ],
  ["a nested path", { className: { target: ["inner", "style"] } }, "inner"],
] as const)("a target given as %s", (_, mapping, prop) => {
  const Component = styled(
    (_props: Record<string, unknown>) => <View testID={testID} {..._props} />,
    mapping as never,
  ) as React.ComponentType<Record<string, unknown>>;
  const inline = { paddingLeft: 10 };

  render(
    <Component
      className="px-0!"
      {...(prop === "inner"
        ? { inner: { style: inline } }
        : { [prop]: inline })}
    />,
  );

  const props = screen.getByTestId(testID).props;
  const value = prop === "inner" ? props.inner.style : props[prop];
  expect(StyleSheet.flatten(value)).toStrictEqual({
    paddingHorizontal: 0,
  });
});
