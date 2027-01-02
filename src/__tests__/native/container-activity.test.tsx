import {
  Activity,
  startTransition,
  Suspense,
  use,
  useEffect,
  useState,
  type ElementType,
} from "react";

import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Pressable } from "react-native-css/components/Pressable";
import { ScrollView } from "react-native-css/components/ScrollView";
import { Text } from "react-native-css/components/Text";
import { TouchableOpacity } from "react-native-css/components/TouchableOpacity";
import { View } from "react-native-css/components/View";
import { registerCSS } from "react-native-css/jest";

const containerID = "container";
const childID = "child";

const RED = { color: "#f00" };

const groupActive = `.group\\/item:active .child { color: red; }`;
const child = <View testID={childID} className="child" />;

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

/** A quick tap shows for a moment after the finger is gone, as with a Pressable */
function waitForTap() {
  act(() => {
    jest.advanceTimersByTime(130);
  });
}

/** A touch event as React Native delivers it: every touch still on screen, and the touches this event changed. */
function touchEvent(onScreen: number[], changed: number[]) {
  return {
    nativeEvent: {
      touches: onScreen.map((identifier) => ({ identifier })),
      changedTouches: changed.map((identifier) => ({ identifier })),
    },
  };
}

test("a size container takes no part in responder negotiation", () => {
  registerCSS(`
    .container { container-name: my-container; container-type: inline-size; }
    @container my-container (width > 100px) {
      .child { color: red; }
    }
  `);

  render(
    <View testID={containerID} className="container">
      <View testID={childID} className="child" />
    </View>,
  );

  expect(
    screen.getByTestId(containerID).props.onStartShouldSetResponder,
  ).toBeUndefined();
});

test("a group its descendants ask only about an attribute takes no part in responder negotiation", () => {
  registerCSS(`
    .group\\/item[data-state="on"] .child { color: red; }
  `);

  render(
    <View
      testID={containerID}
      className="group/item"
      {...{ dataSet: { state: "on" } }}
    >
      <View testID={childID} className="child" />
    </View>,
  );

  expect(screen.getByTestId(childID)).toHaveStyle(RED);
  expect(
    screen.getByTestId(containerID).props.onStartShouldSetResponder,
  ).toBeUndefined();
});

test("a group answers :active from the touches its subtree receives, and stays out of responder negotiation", () => {
  registerCSS(`
    .group\\/item:active .child { color: red; }
  `);

  render(
    <View testID={containerID} className="group/item">
      <View testID={childID} className="child" />
    </View>,
  );

  const container = screen.getByTestId(containerID);
  const child = screen.getByTestId(childID);

  expect(container.props.onStartShouldSetResponder).toBeUndefined();
  expect(child).not.toHaveStyle(RED);

  fireEvent(container, "touchStart", touchEvent([1], [1]));
  expect(child).toHaveStyle(RED);

  fireEvent(container, "touchEndCapture", touchEvent([], [1]));
  waitForTap();
  expect(child).not.toHaveStyle(RED);

  fireEvent(container, "touchStart", touchEvent([2], [2]));
  expect(child).toHaveStyle(RED);

  fireEvent(container, "touchCancelCapture", touchEvent([], [2]));
  waitForTap();
  expect(child).not.toHaveStyle(RED);
});

test("a group stays :active until the last touch that went down inside it ends", () => {
  registerCSS(`
    .group\\/item:active .child { color: red; }
  `);

  render(
    <View testID={containerID} className="group/item">
      <View testID={childID} className="child" />
    </View>,
  );

  const container = screen.getByTestId(containerID);
  const child = screen.getByTestId(childID);

  fireEvent(container, "touchStart", touchEvent([1], [1]));
  fireEvent(container, "touchStart", touchEvent([1, 2], [2]));
  fireEvent(container, "touchEndCapture", touchEvent([2], [1]));
  expect(child).toHaveStyle(RED);

  fireEvent(container, "touchEndCapture", touchEvent([], [2]));
  waitForTap();
  expect(child).not.toHaveStyle(RED);
});

test("a touch that went down outside the group does not keep it :active", () => {
  registerCSS(`
    .group\\/item:active .child { color: red; }
  `);

  render(
    <View testID={containerID} className="group/item">
      <View testID={childID} className="child" />
    </View>,
  );

  const container = screen.getByTestId(containerID);

  fireEvent(container, "touchStart", touchEvent([7, 1], [1]));
  fireEvent(container, "touchEndCapture", touchEvent([7], [1]));
  waitForTap();
  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);
});

test("a touch whose end never reached the group is dropped at the next touch event", () => {
  registerCSS(`
    .group\\/item:active .child { color: red; }
  `);

  render(
    <View testID={containerID} className="group/item">
      <View testID={childID} className="child" />
    </View>,
  );

  const container = screen.getByTestId(containerID);
  const child = screen.getByTestId(childID);

  fireEvent(container, "touchStart", touchEvent([1], [1]));
  fireEvent(container, "touchStart", touchEvent([2], [2]));
  fireEvent(container, "touchEndCapture", touchEvent([], [2]));
  waitForTap();
  expect(child).not.toHaveStyle(RED);
});

test("a touch on a descendant activates the group, as every ancestor of the pressed element is :active", () => {
  registerCSS(`
    .group\\/item:active .child { color: red; }
  `);

  render(
    <View testID={containerID} className="group/item">
      <View testID={childID} className="child" />
    </View>,
  );

  const child = screen.getByTestId(childID);

  fireEvent(child, "touchStart", touchEvent([1], [1]));
  expect(child).toHaveStyle(RED);

  fireEvent(child, "touchEndCapture", touchEvent([], [1]));
  waitForTap();
  expect(child).not.toHaveStyle(RED);
});

test("a group the touches reach keeps the touch handlers it was given", () => {
  registerCSS(`
    .group\\/item:active .child { color: red; }
  `);

  const onTouchStart = jest.fn();
  const onTouchEnd = jest.fn();

  render(
    <View
      testID={containerID}
      className="group/item"
      onTouchStart={onTouchStart}
      onTouchEndCapture={onTouchEnd}
    >
      <View testID={childID} className="child" />
    </View>,
  );

  const container = screen.getByTestId(containerID);

  fireEvent(container, "touchStart", touchEvent([1], [1]));
  expect(onTouchStart).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId(childID)).toHaveStyle(RED);

  fireEvent(container, "touchEndCapture", touchEvent([], [1]));
  expect(onTouchEnd).toHaveBeenCalledTimes(1);
  waitForTap();
  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);
});

test("a group pressed for its own reasons answers :active through its press", () => {
  registerCSS(`
    .group\\/item:active .child { color: red; }
  `);

  const onPress = jest.fn();

  render(
    <View testID={containerID} className="group/item" {...{ onPress }}>
      <View testID={childID} className="child" />
    </View>,
  );

  const container = screen.getByTestId(containerID);
  const child = screen.getByTestId(childID);

  fireEvent(container, "pressIn");
  expect(child).toHaveStyle(RED);

  fireEvent(container, "pressOut");
  expect(child).not.toHaveStyle(RED);

  fireEvent.press(container);
  expect(onPress).toHaveBeenCalledTimes(1);
});

/** One touch and where it is, `on` lists the touches on the event's own view */
function touchAt(pageY: number, on?: number[]) {
  const touches = [
    { identifier: 1, pageX: 0, pageY },
    { identifier: 2, pageX: 200, pageY: 0 },
  ];
  return {
    nativeEvent: {
      touches,
      changedTouches: touches,
      targetTouches: on && touches.filter((it) => on.includes(it.identifier)),
    },
  };
}

test("a group lets go once the finger moves away, as it does to scroll", () => {
  registerCSS(groupActive);
  render(
    <View testID={containerID} className="group/item">
      {child}
    </View>,
  );
  const container = screen.getByTestId(containerID);

  fireEvent(container, "touchStart", touchAt(100, [1]));
  fireEvent(container, "touchMoveCapture", touchAt(92, [1]));
  waitForTap();
  expect(screen.getByTestId(childID)).toHaveStyle(RED);

  fireEvent(container, "touchMoveCapture", touchAt(89, [1]));
  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);

  fireEvent(container, "touchMoveCapture", touchAt(100, [1]));
  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);
  expect(jest.getTimerCount()).toBe(0);
});

test("a group shows a touch that scrolls right away as long as a quick tap", () => {
  registerCSS(groupActive);
  render(
    <View testID={containerID} className="group/item">
      {child}
    </View>,
  );
  const container = screen.getByTestId(containerID);

  fireEvent(container, "touchStart", touchAt(100, [1]));
  act(() => {
    jest.advanceTimersByTime(16);
  });
  fireEvent(container, "touchMoveCapture", touchAt(80, [1]));
  const setTimeout = jest.spyOn(globalThis, "setTimeout");
  for (let pageY = 60; pageY > 0; pageY -= 20) {
    fireEvent(container, "touchMoveCapture", touchAt(pageY, [1]));
  }
  // The rest of the scroll costs nothing
  expect(setTimeout).not.toHaveBeenCalled();
  setTimeout.mockRestore();

  act(() => {
    jest.advanceTimersByTime(113);
  });
  expect(screen.getByTestId(childID)).toHaveStyle(RED);
  act(() => {
    jest.advanceTimersByTime(1);
  });
  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);
});

test("a group doesn't follow a touch that went down elsewhere at the same moment", () => {
  registerCSS(groupActive);
  render(
    <View testID={containerID} className="group/item">
      {child}
    </View>,
  );
  const container = screen.getByTestId(containerID);

  // iOS sends both touches to both views, and each view only its own touch's end
  fireEvent(container, "touchStart", touchAt(100, [1]));
  fireEvent(container, "touchEndCapture", touchEvent([2], [1]));
  waitForTap();

  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);
});

test("a group lets go when the view under the finger is removed, as nothing reports the end of that touch", () => {
  registerCSS(groupActive);
  render(
    <View testID={containerID} className="group/item">
      {child}
    </View>,
  );
  const target = { isConnected: true };

  fireEvent(screen.getByTestId(containerID), "touchStart", {
    ...touchEvent([1], [1]),
    target,
  });
  act(() => {
    jest.advanceTimersByTime(1000);
  });
  expect(screen.getByTestId(childID)).toHaveStyle(RED);

  target.isConnected = false;
  waitForTap();
  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);
  expect(jest.getTimerCount()).toBe(0);
});

test("a group ignores a touch on a view that is gone before the group hears about it", () => {
  registerCSS(groupActive);
  render(
    <View testID={containerID} className="group/item">
      {child}
    </View>,
  );

  fireEvent(screen.getByTestId(containerID), "touchStart", {
    ...touchEvent([1], [1]),
    target: { isConnected: false },
  });

  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);
});

test("a group that is hidden or unmounted during a touch lets go", () => {
  registerCSS(groupActive);
  render(<Held />);
  const touchAndWait = (leave: () => void) => {
    // Hiding a view leaves it connected
    fireEvent(screen.getByTestId(containerID), "touchStart", {
      ...touchEvent([1], [1]),
      target: { isConnected: true },
    });
    expect(screen.getByTestId(childID)).toHaveStyle(RED);
    leave();
    waitForTap();
    expect(jest.getTimerCount()).toBe(0);
  };

  touchAndWait(() => {
    screen.rerender(<Held mode="hidden" />);
  });
  screen.rerender(<Held />);
  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);

  touchAndWait(() => {
    screen.unmount();
  });
});

function Held({ mode = "visible" }: { mode?: "visible" | "hidden" }) {
  return (
    <Activity mode={mode}>
      <View testID={containerID} className="group/item">
        {child}
      </View>
    </Activity>
  );
}

test("a touch in a Modal is only for the groups inside that Modal", () => {
  registerCSS(groupActive);
  render(
    <View testID={containerID} className="group/item">
      {child}
    </View>,
  );
  const container = screen.getByTestId(containerID);
  const outer = {};
  const modal = { nodeName: "RN:ModalHostView", parentNode: outer };
  const inner = { nodeName: "RN:View", parentNode: modal };
  const target = { nodeName: "RN:Text", parentNode: inner };

  const event = { ...touchEvent([1], [1]), target };
  fireEvent(container, "touchStart", { ...event, currentTarget: outer });
  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);

  fireEvent(container, "touchStart", { ...event, currentTarget: inner });
  expect(screen.getByTestId(childID)).toHaveStyle(RED);
});

test("the end of a touch in a Modal doesn't end the one on the group behind it", () => {
  registerCSS(groupActive);
  render(
    <View testID={containerID} className="group/item">
      {child}
    </View>,
  );
  const container = screen.getByTestId(containerID);
  const target = { parentNode: { nodeName: "RN:ModalHostView" } };

  // Both windows number their touches from 0
  fireEvent(container, "touchStart", touchEvent([0], [0]));
  fireEvent(container, "touchStart", { ...touchEvent([0], [0]), target });
  fireEvent(container, "touchEndCapture", { ...touchEvent([], [0]), target });
  waitForTap();
  expect(screen.getByTestId(childID)).toHaveStyle(RED);
});

test("a group ignores a touch event without touches, as a test may send", () => {
  registerCSS(groupActive);
  const onTouchStart = jest.fn();
  render(
    <View
      testID={containerID}
      className="group/item"
      onTouchStart={onTouchStart}
    >
      {child}
    </View>,
  );

  fireEvent(screen.getByTestId(childID), "touchStart");
  fireEvent(screen.getByTestId(childID), "touchStart", { nativeEvent: {} });

  expect(onTouchStart).toHaveBeenCalledTimes(2);
  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);
});

test("a quick tap shows for as long as it does on a Pressable", () => {
  registerCSS(groupActive);
  render(
    <View testID={containerID} className="group/item">
      {child}
    </View>,
  );
  const container = screen.getByTestId(containerID);

  fireEvent(container, "touchStart", touchEvent([1], [1]));
  act(() => {
    jest.advanceTimersByTime(30);
  });
  fireEvent(container, "touchEndCapture", touchEvent([], [1]));
  act(() => {
    jest.advanceTimersByTime(99);
  });
  expect(screen.getByTestId(childID)).toHaveStyle(RED);

  // Another tap starts over
  fireEvent(container, "touchStart", touchEvent([2], [2]));
  fireEvent(container, "touchEndCapture", touchEvent([], [2]));
  act(() => {
    jest.advanceTimersByTime(129);
  });
  expect(screen.getByTestId(childID)).toHaveStyle(RED);
  act(() => {
    jest.advanceTimersByTime(1);
  });
  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);
});

test("a group inside a Pressable leaves its press alone, and still answers :active", () => {
  registerCSS(groupActive);
  const onPress = jest.fn();
  render(
    <Pressable onPress={onPress}>
      <View testID={containerID} className="group/item">
        {child}
      </View>
    </Pressable>,
  );

  fireEvent(screen.getByTestId(childID), "touchStart", touchEvent([1], [1]));
  expect(screen.getByTestId(childID)).toHaveStyle(RED);
  fireEvent.press(screen.getByTestId(childID));
  expect(onPress).toHaveBeenCalledTimes(1);
});

test.each([
  ["View", View],
  ["TouchableOpacity", TouchableOpacity],
  ["Pressable", Pressable],
])(
  "a %s without press handlers answers :active from a press too",
  (_, Type) => {
    registerCSS(groupActive);
    render(
      <Type testID={containerID} className="group/item">
        {child}
      </Type>,
    );

    fireEvent(screen.getByTestId(containerID), "pressIn");
    expect(screen.getByTestId(childID)).toHaveStyle(RED);
    fireEvent(screen.getByTestId(containerID), "pressOut");
    expect(screen.getByTestId(childID)).not.toHaveStyle(RED);
  },
);

test("a Pressable answers :active from its own press only, even without press handlers", () => {
  registerCSS(groupActive);
  render(
    <Pressable testID={containerID} className="group/item">
      {child}
    </Pressable>,
  );
  const { props } = screen.getByTestId(containerID);

  expect(props.onStartShouldSetResponder).toBeInstanceOf(Function);
  expect(props.onTouchStart).toBeUndefined();
});

test.each<[string, ElementType]>([
  ["View", View],
  ["Text", Text],
  ["Pressable", Pressable],
])("a disabled %s isn't :active", (_, Type) => {
  registerCSS(groupActive);
  render(
    <Type testID={containerID} className="group/item" disabled>
      {child}
    </Type>,
  );

  fireEvent(
    screen.getByTestId(containerID),
    "touchStart",
    touchEvent([1], [1]),
  );

  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);
});

test.each<[string, ElementType, object]>([
  ["Pressable", Pressable, { onPress: () => undefined }],
  ["Text", Text, { onPress: () => undefined }],
  ["ScrollView", ScrollView, { onPress: () => undefined }],
  ["ScrollView", ScrollView, { className: "group/item own" }],
])(
  "a %s that starts to handle presses during a touch lets go",
  (_, Type, change) => {
    registerCSS(`${groupActive} .own:active { opacity: 0.5; }`);
    const group = (props = {}) => (
      <Type testID={containerID} className="group/item" {...props}>
        {child}
      </Type>
    );
    const target = { isConnected: true };
    render(group());
    // Fires only what the element listens to, as a touch does
    const send = (
      name: "onTouchStart" | "onTouchEndCapture",
      event: object,
    ) => {
      act(() => {
        const { props } = screen.getByTestId(containerID);
        (props[name] as ((event: object) => void) | undefined)?.(event);
      });
    };

    send("onTouchStart", { ...touchEvent([1], [1]), target });
    screen.rerender(group(change));
    send("onTouchEndCapture", { ...touchEvent([], [1]), target });
    waitForTap();

    expect(screen.getByTestId(childID)).not.toHaveStyle(RED);
    expect(jest.getTimerCount()).toBe(0);
  },
);

test("a press ends a touch that went missing, as when a View becomes a Pressable during it on React Native 0.81", () => {
  registerCSS(groupActive);
  const group = (props = {}) => (
    <View testID={containerID} className="group/item" {...props}>
      {child}
    </View>
  );
  render(group());

  fireEvent(
    screen.getByTestId(containerID),
    "touchStart",
    touchEvent([1], [1]),
  );
  screen.rerender(group({ onPress: () => undefined }));
  fireEvent(screen.getByTestId(containerID), "pressIn");
  fireEvent(screen.getByTestId(containerID), "pressOut");

  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);
});

test.each(["onPress", "onPressIn", "onPressOut", "onPressMove", "onLongPress"])(
  "a group with %s is a Pressable, and :active only when it's pressed itself",
  (name) => {
    registerCSS(groupActive);
    render(
      <View
        testID={containerID}
        className="group/item"
        {...{ [name]: () => undefined }}
      >
        {child}
      </View>,
    );
    const { props } = screen.getByTestId(containerID);

    expect(props.onStartShouldSetResponder).toBeInstanceOf(Function);
    expect(props.onTouchStart).toBeUndefined();
  },
);

test("a group stays the same View whether it is pressed or not", () => {
  registerCSS(groupActive);
  const group = (className: string) => (
    <View testID={containerID} className={className}>
      {child}
    </View>
  );
  render(group("group/item"));
  const host = () => screen.getByTestId(containerID);

  fireEvent(host(), "pressIn");
  screen.rerender(group("group/item other"));

  expect(host().props.onStartShouldSetResponder).toBeUndefined();
  expect(screen.getByTestId(childID)).toHaveStyle(RED);
});

/** A press as React Native's own press handling hears about it, which also decides when it reports the end */
function press(name: "responderGrant" | "responderRelease") {
  fireEvent(screen.getByTestId(containerID), name, {
    persist: () => undefined,
    currentTarget: { measure: () => undefined },
    nativeEvent: { timestamp: Date.now(), pageX: 0, pageY: 0 },
  });
}

function wait(duration: number) {
  act(() => {
    jest.advanceTimersByTime(duration);
  });
}

function Mounted({ onMount }: { onMount: () => void }) {
  useEffect(onMount, [onMount]);
  return null;
}

test("a group whose onPress removes itself lets go after a quick tap, and isn't remounted", () => {
  registerCSS(groupActive);
  const onMount = jest.fn();
  function Card() {
    const [isOpen, setOpen] = useState(false);
    const props = isOpen
      ? {}
      : {
          onPress: () => {
            setOpen(true);
          },
        };
    return (
      <View testID={containerID} className="group/item" {...props}>
        {child}
        <Mounted onMount={onMount} />
      </View>
    );
  }
  render(<Card />);

  press("responderGrant");
  wait(20);
  press("responderRelease");
  expect(screen.getByTestId(childID)).toHaveStyle(RED);

  wait(110);
  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);
  expect(onMount).toHaveBeenCalledTimes(1);

  press("responderGrant");
  expect(screen.getByTestId(childID)).toHaveStyle(RED);
});

test("a group whose onPress is removed while it's held stays :active until the finger lifts", () => {
  registerCSS(groupActive);
  const group = (props = {}) => (
    <View testID={containerID} className="group/item" {...props}>
      {child}
    </View>
  );
  render(group({ onPress: () => undefined }));

  press("responderGrant");
  wait(200);
  screen.rerender(group());
  wait(200);
  expect(screen.getByTestId(childID)).toHaveStyle(RED);

  press("responderRelease");
  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);
});

test("a pressed element that becomes a group is :active", () => {
  registerCSS(`${groupActive} .own:active { opacity: 0.5; }`);
  const group = (className: string) => (
    <View testID={containerID} className={className}>
      {child}
    </View>
  );
  render(group("will-change-container own"));

  press("responderGrant");
  screen.rerender(group("will-change-container own group/item"));
  expect(screen.getByTestId(containerID)).toHaveStyle({ opacity: 0.5 });
  expect(screen.getByTestId(childID)).toHaveStyle(RED);

  wait(130);
  press("responderRelease");
  expect(screen.getByTestId(containerID)).not.toHaveStyle({ opacity: 0.5 });
  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);
});

test("a pressed group that gets an active: class shows it", () => {
  registerCSS(`${groupActive} .own:active { opacity: 0.5; }`);
  const group = (className: string) => (
    <Pressable testID={containerID} className={className}>
      {child}
    </Pressable>
  );
  render(group("group/item"));

  press("responderGrant");
  screen.rerender(group("group/item own"));
  expect(screen.getByTestId(containerID)).toHaveStyle({ opacity: 0.5 });

  wait(130);
  press("responderRelease");
  expect(screen.getByTestId(containerID)).not.toHaveStyle({ opacity: 0.5 });
  expect(screen.getByTestId(childID)).not.toHaveStyle(RED);
});

test("disabling a group for a while doesn't remount it", () => {
  registerCSS(groupActive);
  const onMount = jest.fn();
  const group = (props = {}) => (
    <View testID={containerID} className="group/item" {...props}>
      {child}
      <Mounted onMount={onMount} />
    </View>
  );
  render(group());

  screen.rerender(group({ disabled: true }));
  screen.rerender(group());

  expect(onMount).toHaveBeenCalledTimes(1);
  expect(
    screen.getByTestId(containerID).props.onStartShouldSetResponder,
  ).toBeUndefined();
});

const neverResolves = new Promise<never>(() => undefined);

function NeverResolves() {
  return use(neverResolves);
}

test.each<[string, object]>([
  ["onPress", { onPress: () => undefined }],
  ["an active: class", { className: "group/item own" }],
  ["will-change-pressable", { className: "group/item will-change-pressable" }],
])(
  "a render with %s that React discards doesn't make a group pressable",
  async (_, discarded) => {
    registerCSS(`
      ${groupActive}
      .own:active { opacity: 0.5; }
      .other { margin: 1px; }
    `);
    const onMount = jest.fn();
    const group = (props: object, suspended = false) => (
      <Suspense fallback={null}>
        <View testID={containerID} className="group/item" {...props}>
          {child}
          <Mounted onMount={onMount} />
        </View>
        {suspended ? <NeverResolves /> : null}
      </Suspense>
    );
    render(group({}));

    await act(() => {
      startTransition(() => {
        screen.rerender(group(discarded, true));
      });
      return Promise.resolve();
    });
    screen.rerender(group({ className: "group/item other" }));

    const host = screen.getByTestId(containerID);
    expect(host).toHaveStyle({ margin: 1 });
    expect(host.props.onStartShouldSetResponder).toBeUndefined();
    expect(onMount).toHaveBeenCalledTimes(1);
  },
);
