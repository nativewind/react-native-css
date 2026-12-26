import { Profiler, useEffect } from "react";

import { fireEvent, render, screen } from "@testing-library/react-native";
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

  // Hover still works, though the class itself only asks for press handlers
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

test("will-change-pressable rerenders nothing on press by itself", () => {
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
  expect(onRender).not.toHaveBeenCalled();
});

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
