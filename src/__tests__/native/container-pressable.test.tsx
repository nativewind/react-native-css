import { Platform, Pressable, Text, TextInput } from "react-native";

import {
  act,
  fireEvent,
  render,
  screen,
  userEvent,
} from "@testing-library/react-native";
import { View } from "react-native-css/components/View";
import { registerCSS } from "react-native-css/jest";

const RED = { color: "#f00" };

afterEach(() => {
  jest.restoreAllMocks();
});

test("a size container no rule asks about :active takes no part in responder negotiation", () => {
  registerCSS(`
    .container { container-name: my-container; container-type: inline-size; }
    @container my-container (width > 100px) {
      .child { color: red; }
    }
  `);

  render(
    <View testID="container" className="container">
      <View className="child" />
    </View>,
  );

  const host = screen.getByTestId("container");
  expect(host.props.onStartShouldSetResponder).toBeUndefined();
  expect(host.props.accessible).toBeUndefined();
});

test("a group its descendants ask only about an attribute takes no part in responder negotiation", () => {
  registerCSS(`.group\\/item[data-state="on"] .child { color: red; }`);

  render(
    <View
      testID="group"
      className="group/item"
      {...{ dataSet: { state: "on" } }}
    >
      <View testID="child" className="child" />
    </View>,
  );

  expect(screen.getByTestId("child")).toHaveStyle(RED);
  expect(
    screen.getByTestId("group").props.onStartShouldSetResponder,
  ).toBeUndefined();
});

test("a container leaves an enclosing Pressable's press alone", async () => {
  registerCSS(`
    .container { container-type: inline-size; }
    @container (width > 100px) { .child { color: red; } }
  `);
  const onPress = jest.fn();

  render(
    <Pressable onPress={onPress}>
      <View className="container">
        <Text testID="label">Card</Text>
        <View className="child" />
      </View>
    </Pressable>,
  );

  await userEvent.setup().press(screen.getByTestId("label"));

  expect(onPress).toHaveBeenCalledTimes(1);
});

test("a group a rule asks about :active still answers it through a press", () => {
  registerCSS(`
    .group\\/item .other { color: blue; }
    .group\\/item:active .child { color: red; }
  `);

  render(
    <View testID="group" className="group/item">
      <View testID="child" className="child" />
    </View>,
  );

  const group = screen.getByTestId("group");
  expect(group.props.onStartShouldSetResponder).toBeInstanceOf(Function);

  fireEvent(group, "pressIn");

  expect(screen.getByTestId("child")).toHaveStyle(RED);
});

test("asking one group about :active leaves a differently named group alone", () => {
  registerCSS(`
    .group\\/a:active .child { color: red; }
    .group\\/b[data-state="on"] .child { color: red; }
  `);

  render(
    <>
      <View testID="a" className="group/a">
        <View className="child" />
      </View>
      <View testID="b" className="group/b">
        <View className="child" />
      </View>
    </>,
  );

  expect(
    screen.getByTestId("a").props.onStartShouldSetResponder,
  ).toBeInstanceOf(Function);
  expect(
    screen.getByTestId("b").props.onStartShouldSetResponder,
  ).toBeUndefined();
});

test("a query without a container name asks every container about :active", () => {
  registerCSS(`
    .group\\/item[data-state="on"] .other { color: blue; }
    :where(*:active) .child { color: red; }
  `);

  render(
    <View testID="group" className="group/item">
      <View testID="child" className="child" />
    </View>,
  );

  fireEvent(screen.getByTestId("group"), "pressIn");

  expect(screen.getByTestId("child")).toHaveStyle(RED);
});

test.each([
  ["focus", "ios", false, false],
  ["focus", "ios", true, true],
  ["focus", "macos", false, true],
  ["hover", "ios", true, false],
  ["hover", "android", false, false],
  ["hover", "macos", false, true],
  ["hover", "windows", false, true],
])(
  "a group asked about :%s on %s (TV: %s) is pressable: %s",
  (state, os, isTV, pressable) => {
    jest.replaceProperty(Platform, "OS", os as "ios");
    jest.spyOn(Platform, "isTV", "get").mockReturnValue(isTV);
    registerCSS(`.group\\/item:${state} .child { color: red; }`);

    render(<View testID="group" className="group/item" />);

    expect(
      typeof screen.getByTestId("group").props.onStartShouldSetResponder,
    ).toBe(pressable ? "function" : "undefined");
  },
);

test("a rule for another platform doesn't make a group pressable", () => {
  jest.replaceProperty(Platform, "OS", "android");
  registerCSS(`
    @media ios { .group\\/a:active .child { color: red; } }
    @media native { .group\\/b:active .child { color: red; } }
  `);

  render(
    <>
      <View testID="a" className="group/a" />
      <View testID="b" className="group/b" />
    </>,
  );

  expect(
    screen.getByTestId("a").props.onStartShouldSetResponder,
  ).toBeUndefined();
  expect(
    screen.getByTestId("b").props.onStartShouldSetResponder,
  ).toBeInstanceOf(Function);
});

test("a group that stays a View answers :focus from what's inside it", () => {
  registerCSS(`.group\\/item:focus .child { color: red; }`);

  render(
    <View testID="group" className="group/item">
      <TextInput testID="input" />
      <View testID="child" className="child" />
    </View>,
  );
  fireEvent(screen.getByTestId("input"), "focus");

  expect(
    screen.getByTestId("group").props.onStartShouldSetResponder,
  ).toBeUndefined();
  expect(screen.getByTestId("child")).toHaveStyle(RED);
});

test("will-change-container doesn't make an element pressable", () => {
  registerCSS(`.group\\/item:active .child { color: red; }`);

  render(<View testID="container" className="will-change-container" />);

  expect(
    screen.getByTestId("container").props.onStartShouldSetResponder,
  ).toBeUndefined();
});

test.each([
  ["its name", `.group\\/item:active .child { color: red; }`],
  ["every container", `:where(*:active) .child { color: red; }`],
])("a mounted group answers :active once CSS that asks %s loads", (_, css) => {
  // Adding the handlers re-mounts the group, which is logged
  jest.spyOn(console, "log").mockImplementation(() => undefined);
  registerCSS(`.group\\/item[data-state="on"] .other { color: blue; }`);

  render(
    <View testID="group" className="group/item">
      <View testID="child" className="child" />
    </View>,
  );

  // The group's own class compiles to the same rules as before
  act(() => {
    registerCSS(css);
  });
  fireEvent(screen.getByTestId("group"), "pressIn");

  expect(screen.getByTestId("child")).toHaveStyle(RED);
});
