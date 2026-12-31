import { Profiler, useEffect, type ReactElement } from "react";
import {
  Platform,
  Pressable,
  Text,
  TextInput,
  type ViewProps,
} from "react-native";

import {
  act,
  fireEvent,
  render,
  screen,
  userEvent,
} from "@testing-library/react-native";
import { styled } from "react-native-css";
import { View } from "react-native-css/components/View";
import { registerCSS } from "react-native-css/jest";
import type { ReactTestInstance } from "react-test-renderer";

const RED = { color: "#f00" };

/** Whether an element takes a press that starts on it, rather than leaving it to what's around it */
function takesPresses(testID: string) {
  const { onStartShouldSetResponder } = screen.getByTestId(testID)
    .props as ViewProps;
  return onStartShouldSetResponder?.({} as never) ?? false;
}

/** Whether a screen reader, a keyboard or a press stops at it */
function isControl({ props }: ReactTestInstance) {
  const { accessible, focusable, onStartShouldSetResponder } =
    props as ViewProps;
  return [accessible, focusable, onStartShouldSetResponder].some(Boolean);
}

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

test("a query without a container name can ask any container about :active", () => {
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

    render(
      <View testID="group" className="group/item">
        <View className="child" />
      </View>,
    );

    expect(takesPresses("group")).toBe(pressable);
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
      <View testID="a" className="group/a">
        <View className="child" />
      </View>
      <View testID="b" className="group/b">
        <View className="child" />
      </View>
    </>,
  );

  expect(["a", "b"].map(takesPresses)).toStrictEqual([false, true]);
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

describe("a group in an app that asks another group of its name about :active", () => {
  beforeEach(() => {
    registerCSS(`
      .group:active .asks { color: red; }
      .group[data-state="on"] .other { color: blue; }
      .own:active { opacity: 0.5; }
      .own-focus:focus { opacity: 0.5; }
    `);
  });

  test("leaves an enclosing Pressable's press alone, and is no control itself", async () => {
    const onPress = jest.fn();
    render(
      <>
        <View testID="asked" className="group">
          <View className="asks" />
        </View>
        <Pressable onPress={onPress}>
          <View testID="group" className="group">
            <Text testID="label">Card</Text>
          </View>
        </Pressable>
      </>,
    );
    await userEvent.setup().press(screen.getByTestId("label"));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(takesPresses("asked")).toBe(true);
    expect(isControl(screen.getByTestId("group"))).toBe(false);
  });

  test("isn't disabled to Testing Library, and neither is what's inside", () => {
    const onLayout = jest.fn();
    render(
      <View testID="group" className="group" onLayout={onLayout}>
        <Pressable testID="button" />
      </View>,
    );
    fireEvent(screen.getByTestId("group"), "layout", {
      nativeEvent: { layout: { width: 1, height: 1 } },
    });

    expect(onLayout).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("group")).toBeEnabled();
    expect(screen.getByTestId("button")).toBeEnabled();
  });

  test("takes presses once something inside asks, re-mounting and re-rendering nothing else", () => {
    const mounted = jest.fn();
    const rendered = jest.fn();
    const Sibling = styled(
      (_props: ViewProps) => {
        rendered();
        useEffect(() => {
          mounted();
        }, []);
        return null;
      },
      { className: "style" },
    );
    const sibling = <Sibling className="other" />;
    const tree = (className: string) => (
      <View testID="group" className="group">
        {sibling}
        <View testID="child" className={className} />
      </View>
    );

    render(tree("other"));
    expect(takesPresses("group")).toBe(false);
    rendered.mockClear();

    screen.rerender(tree("asks"));
    fireEvent(screen.getByTestId("group"), "pressIn");

    expect(screen.getByTestId("child")).toHaveStyle(RED);
    expect(screen.getByTestId("group").props).toMatchObject({
      accessible: true,
      focusable: true,
    });
    expect(mounted).toHaveBeenCalledTimes(1);
    // Only for the new props its group was given
    expect(rendered).toHaveBeenCalledTimes(1);
  });

  test("starts the way most groups with its classes ended up, and still ends up right", () => {
    const mount = (className: string) => {
      const onRender = jest.fn();
      render(
        <Profiler id="group" onRender={onRender}>
          <View testID="group" className="group like-the-others">
            <View className={className} />
          </View>
        </Profiler>,
      );
      const result = [takesPresses("group"), onRender.mock.calls.length];
      screen.unmount();
      return result;
    };

    expect(
      ["asks", "asks", "other", "asks", "other", "other", "other"].map(mount),
    ).toStrictEqual([
      [true, 2],
      [true, 1],
      [false, 2],
      [true, 1],
      [false, 2],
      [false, 2],
      [false, 1],
    ]);
  });

  describe("renders once", () => {
    const commits = (group: ReactElement) => {
      const onRender = jest.fn();
      render(
        <Profiler id="group" onRender={onRender}>
          {group}
        </Profiler>,
      );
      return onRender.mock.calls.length;
    };
    const asks = <View className="asks" />;

    beforeEach(() => {
      // Guess that these need their presses
      for (const className of ["group", "group own"]) {
        render(<View className={className}>{asks}</View>).unmount();
      }
    });

    test.each([
      ["a press handler and a child that asks", { onPress: jest.fn() }, asks],
      ["a label and nothing that asks", { accessibilityLabel: "Card" }, null],
      ["its own active: class", { className: "group own" }, null],
    ])("with %s", (_, props, child) => {
      const group = (
        <View testID="group" className="group" {...props}>
          {child}
        </View>
      );

      expect([commits(group), takesPresses("group")]).toStrictEqual([1, true]);
    });

    test("with its own focus: class on a TV", () => {
      jest.spyOn(Platform, "isTV", "get").mockReturnValue(true);
      const group = <View testID="group" className="group own-focus" />;

      expect([commits(group), takesPresses("group")]).toStrictEqual([1, true]);
    });
  });

  test.each([
    ["its own active: class", { className: "group own" }],
    ["will-change-pressable", { className: "group will-change-pressable" }],
    ["a press handler", { onLongPress: jest.fn() }],
    ["only onPressMove", { onPressMove: jest.fn() } as ViewProps],
    ["aria-disabled={false}", { "aria-disabled": false }],
    ["aria-checked={false}", { "aria-checked": false }],
    ["aria-expanded={false}", { "aria-expanded": false }],
    ["aria-valuenow={-1}", { "aria-valuenow": -1 }],
    ["an accessibility prop", { accessibilityLabel: "Card" }],
    [
      "a screen reader told to stop at it",
      { importantForAccessibility: "yes" },
    ],
  ] as [string, ViewProps][])("takes presses with %s", (_, props) => {
    render(<View testID="group" className="group" {...props} />);

    expect(takesPresses("group")).toBe(true);
    expect(screen.getByTestId("group").props.accessible).toBe(true);
  });

  test.each([
    { accessible: false },
    { focusable: false },
    { tabIndex: -1 },
    { accessibilityElementsHidden: true },
    { accessibilityViewIsModal: true },
  ] as ViewProps[])("leaves presses alone with %p", (props) => {
    render(<View testID="group" className="group" {...props} />);
    const group = screen.getByTestId("group", { includeHiddenElements: true });

    expect(isControl(group)).toBe(false);
  });

  test("becoming one re-mounts nothing in a View that was pressable already", () => {
    const mounted = jest.fn();
    function MountCounter() {
      useEffect(() => {
        mounted();
      }, []);
      return null;
    }
    const tree = (className: string) => (
      <View className={className} {...{ onPress: jest.fn() }}>
        <MountCounter />
      </View>
    );

    render(tree("will-change-container"));
    screen.rerender(tree("group"));

    expect(mounted).toHaveBeenCalledTimes(1);
  });
});

test("a query without a container name asks only the nearest container", () => {
  registerCSS(`
    .group[data-state="on"] .other { color: blue; }
    :where(*:active) .child { color: red; }
  `);

  render(
    <View testID="outer" className="group">
      <View testID="nearest" className="group">
        <View className="child" />
      </View>
      <View testID="sibling" className="group" />
    </View>,
  );

  expect(["outer", "nearest", "sibling"].map(takesPresses)).toStrictEqual([
    false,
    true,
    false,
  ]);
});
