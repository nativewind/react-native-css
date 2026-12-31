import { Profiler, useEffect } from "react";

import { fireEvent, render, screen } from "@testing-library/react-native";
import { Pressable } from "react-native-css/components/Pressable";
import { Text } from "react-native-css/components/Text";
import { View } from "react-native-css/components/View";
import { registerCSS } from "react-native-css/jest";

const parentID = "parent";
const childID = "child";

const log = jest.fn();

beforeAll(() => {
  jest.spyOn(console, "log").mockImplementation(log);
});

beforeEach(() => {
  log.mockClear();
});

test("adding a group", () => {
  registerCSS(
    `.group .my-class {
      color: red;
    }`,
  );

  render(
    <View testID={parentID}>
      <Text testID={childID} className="my-class" />
    </View>,
  );

  const child = screen.getByTestId(childID);

  expect(child.props.style).toStrictEqual(undefined);

  screen.rerender(
    <View testID={parentID} className="group">
      <Text testID={childID} className="my-class" />
    </View>,
  );

  expect(log.mock.calls).toEqual([
    [
      "ReactNativeCss: className 'group' added or removed a container after the initial render. This causes the components state to be reset and all children be re-mounted. This will cause unexpected behavior. Use the className 'will-change-container' to avoid this warning. If this was caused by sibling components being added/removed, use a 'key' prop so React can track the component correctly.",
    ],
  ]);
});

test("will-change-container", () => {
  registerCSS(
    `.group .my-class {
      color: red;
    }`,
  );

  render(
    <View testID={parentID} className="will-change-container">
      <Text testID={childID} className="my-class" />
    </View>,
  );

  const child = screen.getByTestId(childID);

  expect(child.props.style).toStrictEqual(undefined);

  screen.rerender(
    <View testID={parentID} className="group">
      <Text testID={childID} className="my-class" />
    </View>,
  );

  // There shouldn't be any error, as we continued to have a container
  expect(log.mock.calls).toEqual([]);
});

test("will-change-pressable", () => {
  registerCSS(
    `.my-class:active { width: 1px; }
    .my-class:hover { width: 2px; }`,
  );

  const mounted = jest.fn();
  function Child() {
    useEffect(mounted, []);
    return null;
  }

  render(
    <View testID={parentID} className="will-change-pressable">
      <Child />
    </View>,
  );

  screen.rerender(
    <View testID={parentID} className="will-change-pressable my-class">
      <Child />
    </View>,
  );

  const parent = screen.getByTestId(parentID);
  fireEvent(parent, "pressIn");
  expect(parent.props.style).toStrictEqual({ width: 1 });
  fireEvent(parent, "pressOut");

  fireEvent(parent, "hoverIn");
  expect(parent.props.style).toStrictEqual({ width: 2 });

  screen.rerender(
    <View testID={parentID} className="will-change-pressable">
      <Child />
    </View>,
  );

  // The View was a Pressable from the start, so the child never remounted
  expect(mounted).toHaveBeenCalledTimes(1);
  expect(log.mock.calls).toEqual([]);
});

test("adding an active style", () => {
  registerCSS(`.my-class:active { width: 1px; }`);

  render(<View testID={parentID} />);
  screen.rerender(<View testID={parentID} className="my-class" />);

  expect(log.mock.calls).toEqual([
    [
      "ReactNativeCss: className 'my-class' added or removed a pressable state after the initial render. This causes the components state to be reset and all children be re-mounted. This will cause unexpected behavior. Use the className 'will-change-pressable' to avoid this warning. If this was caused by sibling components being added/removed, use a 'key' prop so React can track the component correctly.",
    ],
  ]);
});

test("will-change-pressable rerenders nothing on press or hover by itself", () => {
  // Registers the will-change classes
  registerCSS("");

  const onRender = jest.fn();
  render(
    <Profiler id={parentID} onRender={onRender}>
      <View
        testID={parentID}
        className="will-change-pressable will-change-variable"
      >
        <Text />
      </View>
    </Profiler>,
  );

  const parent = screen.getByTestId(parentID);
  expect(parent.props.onResponderGrant).toBeDefined();

  onRender.mockClear();
  fireEvent(parent, "pressIn");
  fireEvent(parent, "pressOut");
  fireEvent(parent, "hoverIn");
  fireEvent(parent, "hoverOut");
  expect(onRender).not.toHaveBeenCalled();
});

test.each([
  ["hover", "hoverIn"],
  ["active", "pressIn"],
])(
  "will-change-pressable applies %s: when it's added in the middle of one",
  (state, event) => {
    registerCSS(`.my-class:${state} { width: 1px; }`);

    render(<Pressable testID={parentID} className="will-change-pressable" />);
    fireEvent(screen.getByTestId(parentID), event);
    screen.rerender(
      <Pressable
        testID={parentID}
        className="will-change-pressable my-class"
      />,
    );

    expect(screen.getByTestId(parentID)).toHaveStyle({ width: 1 });
  },
);

test("removing a class whose media query never matched warns about nothing", () => {
  registerCSS(`@media (min-width: 9999px) { .wide { height: 5px } }`);

  // Mounted with the class
  const mounted = render(<Text className="wide" />);
  mounted.rerender(<Text />);

  // Mounted unstyled, then given the class
  const upgraded = render(<Text />);
  upgraded.rerender(<Text className="wide" />);
  upgraded.rerender(<Text />);

  expect(log.mock.calls).toEqual([]);
});
