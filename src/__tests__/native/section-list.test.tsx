import { createRef, useEffect, type ReactElement } from "react";
import {
  SectionList as RNSectionList,
  View as RNView,
  StyleSheet,
} from "react-native";

import { fireEvent, render, screen } from "@testing-library/react-native";
import { SectionList, View } from "react-native-css/components";
import { registerCSS } from "react-native-css/jest";
import { vars } from "react-native-css/native";

// With globalClassNamePolyfill, React Native's list loads our View and ScrollView
jest.mock("@react-native/virtualized-lists/Lists/VirtualizedList", () => {
  const React = jest.requireActual<object>("react");
  const RN = jest.requireActual<typeof import("react-native")>("react-native");
  // Read when the list renders, as the wrappers are still loading here
  const { requireActual } = jest;
  const polyfilled = Object.create(RN, {
    View: {
      get: () =>
        requireActual<typeof import("../../components/View")>(
          "../../components/View",
        ).View,
    },
    ScrollView: {
      get: () =>
        Object.assign(
          requireActual<typeof import("../../components/ScrollView")>(
            "../../components/ScrollView",
          ).ScrollView,
          // Inherited in Jest's mock, so our wrapper doesn't copy it
          {
            Context: (RN.ScrollView as unknown as { Context: unknown }).Context,
          },
        ),
    },
  }) as object;

  let list: unknown;
  jest.isolateModules(() => {
    jest.doMock("react", () => React);
    jest.doMock("react-native", () => polyfilled);
    list = jest.requireActual(
      "@react-native/virtualized-lists/Lists/VirtualizedList",
    );
  });
  jest.dontMock("react");
  jest.dontMock("react-native");
  return list;
});

const mounted = jest.fn();

function Header({ className }: { className?: string }) {
  useEffect(() => {
    mounted();
  }, []);
  return <View testID="content" className={className} />;
}

function Row() {
  useEffect(() => {
    mounted("row");
  }, []);
  return <View testID="row" className="current" />;
}

/** The View React Native puts around the header */
function header() {
  let node = screen.getByTestId("content").parent;
  while (node && (node.type as unknown) !== "View") node = node.parent;
  if (!node) throw new Error("The header isn't in a View");
  return node;
}
const headerStyle = () =>
  StyleSheet.flatten((header().props as { style?: object }).style);

beforeEach(() => {
  mounted.mockClear();
  registerCSS(`
    .pad { padding: 2px }
    .grow { flex-grow: 1 }
    .red { color: red }
    .blue { color: blue }
    .fg { --fg: green }
    .bg { background-color: var(--fg) }
    .current { border-color: currentcolor }
    .move { transform: translateX(8px) }
    .fade { transition: opacity 1s }
    .query { container-type: inline-size }
    .press:active { opacity: 0.5 }
  `);
});

afterEach(() => {
  jest.restoreAllMocks();
});

const list = (props: object, content: ReactElement = <Header />) => (
  <SectionList
    sections={[{ data: [1] }]}
    renderItem={() => <Row />}
    ListHeaderComponent={content}
    {...props}
  />
);

test("the header and footer classes style React Native's Views, under their inline styles", () => {
  const ref = createRef<RNSectionList>();
  render(
    list({
      ref,
      className: "list",
      contentContainerClassName: "content",
      ListHeaderComponentClassName: "pad grow",
      ListHeaderComponentStyle: { padding: 3 },
      ListFooterComponent: <View testID="footer" />,
      ListFooterComponentClassName: "pad",
    }),
  );

  expect(headerStyle()).toStrictEqual({ padding: 3, flexGrow: 1 });
  const footer = screen
    .UNSAFE_getAllByType(RNView)
    .map((view) => StyleSheet.flatten(view.props.style as object));
  expect(footer).toContainEqual({ padding: 2 });
  // The rest is left to the ScrollView
  const { props } = screen.UNSAFE_getByType(RNSectionList);
  expect(props).toMatchObject({
    className: "list",
    contentContainerClassName: "content",
  });
  expect(typeof ref.current?.scrollToLocation).toBe("function");
});

test("a header class reads what the list's classes set, and its own win", () => {
  const props = {
    className: "red fg",
    ListHeaderComponentClassName: "bg current",
  };
  const content = <Header className="current" />;
  render(list(props, content));
  expect(headerStyle()).toStrictEqual({
    backgroundColor: "green",
    borderColor: "#f00",
  });
  expect(screen.getByTestId("content")).toHaveStyle({ borderColor: "#f00" });

  screen.rerender(
    list({ ...props, ListHeaderComponentClassName: "current blue" }, content),
  );
  expect(headerStyle()).toStrictEqual({ borderColor: "#00f", color: "#00f" });
  expect(screen.getByTestId("content")).toHaveStyle({ borderColor: "#00f" });
  // The rows only get the list's
  expect(screen.getByTestId("row")).toHaveStyle({ borderColor: "#f00" });
});

test.each(["fade", "query", "press"])(
  "grow still sizes the header next to %s",
  (className) => {
    // The Views around the header's contents
    const depth = () => {
      let count = 0;
      let node = screen.getByTestId("content").parent;
      for (; node; node = node.parent) {
        if ((node.type as unknown) === "View") count++;
      }
      return count;
    };
    render(list({ ListHeaderComponentClassName: "grow" }));
    const plain = depth();

    screen.rerender(
      list({ ListHeaderComponentClassName: `grow ${className}` }),
    );
    expect(headerStyle()).toMatchObject({ flexGrow: 1 });
    // It's on the View React Native adds, not on one of ours inside it
    expect(depth()).toBe(plain);
  },
);

test("only the resolved style reaches React Native's View", () => {
  render(list({ ListHeaderComponentClassName: "pad" }));
  expect(header().props as object).toHaveProperty("style", { padding: 2 });

  screen.rerender(
    list({
      ListHeaderComponentClassName: "pad",
      ListHeaderComponentStyle: { margin: 1 },
    }),
  );
  expect((header().props as { style: unknown }).style).toStrictEqual([
    { padding: 2 },
    [{ margin: 1 }],
  ]);
});

test("a header class with a press state follows the header's presses", () => {
  render(list({ ListHeaderComponentClassName: "pad press" }));
  fireEvent(screen.getByTestId("content"), "pressIn");
  expect(headerStyle()).toMatchObject({ opacity: 0.5 });
  fireEvent(screen.getByTestId("content"), "pressOut");
  expect(headerStyle()).toStrictEqual({ padding: 2 });
});

test("changing the header's class or style remounts nothing, without a warning", () => {
  const log = jest.spyOn(console, "log").mockImplementation();
  render(list({ ListHeaderComponentClassName: undefined }));
  const instance = screen.UNSAFE_getByType(RNSectionList).instance as unknown;

  for (const props of [
    { ListHeaderComponentClassName: "pad" },
    { ListHeaderComponentClassName: "red" },
    { ListHeaderComponentClassName: "pad", ListHeaderComponentStyle: {} },
    { ListHeaderComponentClassName: undefined },
  ]) {
    screen.rerender(list(props));
  }

  expect(mounted.mock.calls).toStrictEqual([[], ["row"]]);
  expect(screen.UNSAFE_getByType(RNSectionList).instance === instance).toBe(
    true,
  );
  expect(log).not.toHaveBeenCalled();
});

test.each(["Header", "Footer"])(
  "adding a %s class to a list that had none keeps its contents",
  (part) => {
    const tree = (extra: object) =>
      list({
        ListHeaderComponent: null,
        [`List${part}Component`]: <Header />,
        ...extra,
      });
    render(tree({}));
    screen.rerender(tree({ [`List${part}ComponentClassName`]: "pad" }));
    expect(headerStyle()).toStrictEqual({ padding: 2 });
    screen.rerender(tree({}));
    expect(mounted.mock.calls.filter(([row]) => !row)).toHaveLength(1);
  },
);

test("an inverted list's header stays upright and keeps its other classes", () => {
  render(
    list({
      inverted: true,
      ListHeaderComponentClassName: "move grow bg",
      ListHeaderComponentStyle: vars({ "--fg": "green" }),
    }),
  );
  expect(headerStyle()).toStrictEqual({
    flexGrow: 1,
    backgroundColor: "green",
    transform: [{ scaleY: -1 }],
  });
});

test("VirtualizedSectionList applies its header and footer classes", () => {
  // The entry apps load, where Jest would pick index.ts. React Native leaves
  // this component out of its types.
  const components = jest.requireActual<{
    VirtualizedSectionList: typeof RNSectionList;
  }>("../../components/index.cts");
  const { VirtualizedSectionList } = components;
  const ref = createRef<RNSectionList>();

  render(
    <VirtualizedSectionList
      ref={ref}
      sections={[]}
      getItem={() => undefined}
      getItemCount={() => 0}
      ListHeaderComponent={<Header />}
      ListHeaderComponentClassName="pad"
    />,
  );

  expect(headerStyle()).toStrictEqual({ padding: 2 });
  expect(typeof ref.current?.scrollToLocation).toBe("function");
  // A new type on each read would remount the list on every render
  expect(components.VirtualizedSectionList).toBe(VirtualizedSectionList);
});
