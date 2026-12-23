import { I18nManager, StyleSheet } from "react-native";

import { render, screen } from "@testing-library/react-native";
import { Pressable } from "react-native-css/components/Pressable";
import { ScrollView } from "react-native-css/components/ScrollView";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";
import { styled } from "react-native-css/native";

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

/** The style an app gets, without the keys that were unset */
function set(style: object) {
  return Object.fromEntries(
    Object.entries(style).filter(([, value]) => value !== undefined),
  );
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
  [
    "border-0!",
    { borderStartWidth: 1, borderHorizontalWidth: 2, borderVerticalWidth: 3 },
    { borderWidth: 0 },
  ],
  ["border-red!", { borderBlockColor: "blue" }, { borderColor: "#f00" }],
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

  expect(set(style)).toStrictEqual(expected);
  expect(inline).toStrictEqual(copy);
});

// An unset key has to be there, as undefined, for React Native to drop the inline value
test("the inline key is unset in the layer above it", () => {
  const inline = [{ paddingLeft: 10 }, [{ paddingTop: 5 }]];

  render(<View testID={testID} className="px-0!" style={inline} />);

  expect(screen.getByTestId(testID).props.style).toStrictEqual([
    ...inline,
    { paddingHorizontal: 0, paddingLeft: undefined },
  ]);
  expect(inline).toStrictEqual([{ paddingLeft: 10 }, [{ paddingTop: 5 }]]);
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

test.each([
  [true, { paddingStart: 1, paddingEnd: 2 }, { paddingLeft: 0, paddingEnd: 2 }],
  [
    false,
    { paddingStart: 1, paddingEnd: 2 },
    { paddingLeft: 0, paddingStart: 1 },
  ],
])("right-to-left with swapLeftAndRightInRTL(%p)", (swap, inline, expected) => {
  I18nManager.isRTL = true;
  I18nManager.doLeftAndRightSwapInRTL = swap;

  const style = styleOf(
    <View testID={testID} className="pl-0!" style={inline} />,
  );

  expect(set(style)).toStrictEqual(expected);
});

test("a Pressable's callback style", () => {
  const style = styleOf(
    <Pressable
      testID={testID}
      className="px-0!"
      style={() => ({ paddingLeft: 10 })}
    />,
  );

  expect(set(style)).toStrictEqual({ paddingHorizontal: 0 });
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

  expect(set(style)).toStrictEqual({ paddingHorizontal: 0 });
});

test.each([
  ["a string", { className: "style" }, "style"],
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
  expect(set(StyleSheet.flatten(value) as object)).toStrictEqual({
    paddingHorizontal: 0,
  });
});
