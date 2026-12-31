import { useEffect } from "react";
import {
  VirtualizedList as RNVirtualizedList,
  StyleSheet,
  type StyleProp,
} from "react-native";

import { fireEvent, render, screen } from "@testing-library/react-native";
import { FlatList } from "react-native-css/components/FlatList";
import { ScrollView } from "react-native-css/components/ScrollView";
import { SectionList } from "react-native-css/components/SectionList";
import { View } from "react-native-css/components/View";
import { VirtualizedList } from "react-native-css/components/VirtualizedList";
import { registerCSS } from "react-native-css/jest";
import { StyleCollection, vars } from "react-native-css/native";

const mounted = jest.fn();

function Child({ testID }: { testID: string }) {
  useEffect(() => {
    mounted(testID);
  }, [testID]);
  return <View testID={testID} className="child" />;
}

/** The View React Native puts around a part */
function part(testID: string) {
  let node = screen.getByTestId(testID).parent;
  while (node && (node.type as unknown) !== "View") node = node.parent;
  if (!node) throw new Error("The part isn't in a View");
  return node;
}

function partStyle(testID: string) {
  return StyleSheet.flatten(
    (part(testID).props as { style?: StyleProp<object> }).style,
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

/** With globalClassNamePolyfill, React Native's list renders our View and ScrollView, and the stylesheet says so */
function enablePolyfill() {
  StyleCollection.classNamePolyfill = true;

  const RN = jest.requireActual<typeof import("react-native")>("react-native");
  const list = RNVirtualizedList.prototype as unknown as {
    render: () => unknown;
  };
  const { View: RNView, ScrollView: RNScrollView } = RN;
  // Inherited in Jest's mock, so our wrapper doesn't copy it
  const { Context } = RNScrollView as unknown as { Context: unknown };
  const CssScrollView = Object.assign(ScrollView, { Context });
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
  jest
    .spyOn(RN, "ScrollView", "get")
    .mockImplementation(() => (inList ? CssScrollView : RNScrollView));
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
    .press:active { opacity: 0.5 }
    .group .child { margin: 3px }
    .query { container-type: inline-size }
    @container (min-width: 100px) { .child { top: 1px } }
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

  test.each(["Header", "Footer"])(
    "a %s class still applies without the polyfill",
    (part) => {
      render(
        lists[name]({
          className: "list",
          [`List${part}Component`]: <Child testID="content" />,
          [`List${part}ComponentClassName`]: "part",
        }),
      );

      expect(partStyle("content")).toMatchObject({ color: "#f00", padding: 2 });
      expect(screen.getByTestId("content")).toHaveStyle({ width: 5 });
    },
  );

  test("a header's group, container and vars() stay in the header", () => {
    enablePolyfill();
    render(
      lists[name]({
        ListHeaderComponent: <Child testID="content" />,
        ListHeaderComponentClassName: "group query",
        ListHeaderComponentStyle: vars({ "--size": "7px" }),
      }),
    );
    fireEvent(part("content"), "layout", {
      nativeEvent: { layout: { width: 200, height: 20 } },
    });

    expect(screen.getByTestId("content")).toHaveStyle({
      margin: 3,
      top: 1,
      width: 7,
    });
    const row = screen.getByTestId("row");
    expect(row).not.toHaveStyle({ margin: 3 });
    expect(row).not.toHaveStyle({ top: 1 });
    expect(row).not.toHaveStyle({ width: 7 });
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

test("active: works on a header class", () => {
  enablePolyfill();
  render(
    lists.FlatList({
      ListHeaderComponent: <Child testID="content" />,
      ListHeaderComponentClassName: "press",
    }),
  );
  // The header itself has to take the press, not the list around it
  expect(part("content").props).toHaveProperty("onStartShouldSetResponder");
  fireEvent(part("content"), "pressIn");

  expect(partStyle("content")).toStrictEqual({ opacity: 0.5 });
});

test.each([
  ["FlatList", lists.FlatList],
  ["VirtualizedList", lists.VirtualizedList],
  [
    "SectionList",
    (props: object) => (
      <SectionList
        sections={[{ data: [1] }]}
        keyExtractor={String}
        renderItem={() => <Child testID="row" />}
        {...props}
      />
    ),
  ],
])(
  "%s keeps the classes of an absent header and footer to itself",
  (_, list) => {
    enablePolyfill();
    for (const className of ["part", "", undefined]) {
      render(
        list({
          testID: "list",
          ListHeaderComponent: null,
          ListHeaderComponentClassName: className,
          ListFooterComponentClassName: className,
        }),
      );

      expect(
        Object.keys(screen.getByTestId("list").props).filter((prop) =>
          prop.endsWith("ClassName"),
        ),
      ).toStrictEqual([]);
      screen.unmount();
    }
  },
);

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
