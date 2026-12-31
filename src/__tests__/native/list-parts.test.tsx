import { useEffect } from "react";
import {
  VirtualizedList as RNVirtualizedList,
  StyleSheet,
  type StyleProp,
} from "react-native";

import { render, screen } from "@testing-library/react-native";
import { FlatList } from "react-native-css/components/FlatList";
import { View } from "react-native-css/components/View";
import { VirtualizedList } from "react-native-css/components/VirtualizedList";
import { registerCSS } from "react-native-css/jest";
import { StyleCollection } from "react-native-css/native";

const mounted = jest.fn();

function Child({ testID }: { testID: string }) {
  useEffect(() => {
    mounted(testID);
  }, [testID]);
  return <View testID={testID} className="child" />;
}

/** The style of the View React Native puts around a part */
function partStyle(testID: string) {
  let node = screen.getByTestId(testID).parent;
  while (node && (node.type as unknown) !== "View") node = node.parent;
  return StyleSheet.flatten(
    (node?.props as { style?: StyleProp<object> }).style,
  );
}

const lists = {
  FlatList: (props: object) => (
    <FlatList data={[1]} renderItem={() => <Child testID="row" />} {...props} />
  ),
  VirtualizedList: (props: object) => (
    <VirtualizedList
      data={[1]}
      getItem={(data: number[], index) => data[index]}
      getItemCount={(data: number[]) => data.length}
      keyExtractor={String}
      renderItem={() => <Child testID="row" />}
      {...props}
    />
  ),
};

/** With globalClassNamePolyfill, React Native's list renders our View, and the stylesheet says so */
function enablePolyfill() {
  StyleCollection.classNamePolyfill = true;

  const RN = jest.requireActual<typeof import("react-native")>("react-native");
  const list = RNVirtualizedList.prototype as unknown as {
    render: () => unknown;
  };
  const { View: RNView } = RN;
  const { render: renderList } = list;
  let inList = false;
  jest.spyOn(list, "render").mockImplementation(function (this: unknown) {
    inList = true;
    try {
      return renderList.call(this);
    } finally {
      inList = false;
    }
  });
  jest
    .spyOn(RN, "View", "get")
    .mockImplementation(() => (inList ? View : RNView));
}

beforeEach(() => {
  mounted.mockClear();
  registerCSS(`
    .list { color: blue; font-size: 10px; --size: 1px }
    .part { color: red; font-size: 30px; --size: 5px; padding: 2px }
    .child {
      border-color: currentcolor;
      letter-spacing: 1em;
      width: var(--size);
    }
    .read { height: var(--size); padding: 2px }
    .move { translate: 8px }
  `);
});

afterEach(() => {
  StyleCollection.classNamePolyfill = undefined;
  jest.restoreAllMocks();
});

describe.each(Object.keys(lists) as (keyof typeof lists)[])("%s", (name) => {
  test.each(["Header", "Footer"])(
    "a %s class styles that part and what's inside it, not the rows",
    (part) => {
      enablePolyfill();
      render(
        lists[name]({
          className: "list",
          [`List${part}Component`]: <Child testID="content" />,
          [`List${part}ComponentClassName`]: "part",
        }),
      );

      expect(partStyle("content")).toMatchObject({ color: "#f00", padding: 2 });
      expect(screen.getByTestId("content")).toHaveStyle({
        borderColor: "#f00",
        letterSpacing: 30,
        width: 5,
      });
      expect(screen.getByTestId("row")).toHaveStyle({
        borderColor: "#00f",
        letterSpacing: 10,
        width: 1,
      });
    },
  );

  test("a header class still applies without the polyfill", () => {
    render(
      lists[name]({
        className: "list",
        ListHeaderComponent: <Child testID="content" />,
        ListHeaderComponentClassName: "part",
      }),
    );

    expect(partStyle("content")).toMatchObject({ color: "#f00", padding: 2 });
    expect(screen.getByTestId("content")).toHaveStyle({ width: 5 });
  });
});

test("a header reads the list's variables, under its inline style", () => {
  enablePolyfill();
  render(
    lists.FlatList({
      className: "list",
      ListHeaderComponent: () => <Child testID="content" />,
      ListHeaderComponentClassName: "read",
      ListHeaderComponentStyle: { padding: 3 },
    }),
  );

  expect(partStyle("content")).toStrictEqual({ height: 1, padding: 3 });
});

test("a transform class leaves an inverted list's header upright", () => {
  enablePolyfill();
  render(
    lists.FlatList({
      inverted: true,
      ListHeaderComponent: <Child testID="content" />,
      ListHeaderComponentClassName: "move",
    }),
  );

  expect(partStyle("content")).toStrictEqual({ transform: [{ scaleY: -1 }] });
});

test("adding a header class re-mounts nothing", () => {
  enablePolyfill();
  const tree = (ListHeaderComponentClassName?: string) =>
    lists.FlatList({
      ListHeaderComponent: <Child testID="content" />,
      ListHeaderComponentClassName,
    });
  render(tree());
  screen.rerender(tree("part"));
  screen.rerender(tree());

  expect(mounted.mock.calls.sort()).toStrictEqual([["content"], ["row"]]);
});
