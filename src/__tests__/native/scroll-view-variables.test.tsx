import {
  Profiler,
  useEffect,
  type ComponentType,
  type ReactElement,
} from "react";
import {
  ScrollView as RNScrollView,
  SectionList as RNSectionList,
  View as RNView,
} from "react-native";

import { render, screen } from "@testing-library/react-native";
import { FlatList } from "react-native-css/components/FlatList";
import { ScrollView } from "react-native-css/components/ScrollView";
import { Text } from "react-native-css/components/Text";
import { View } from "react-native-css/components/View";
import { VirtualizedList } from "react-native-css/components/VirtualizedList";
import { registerCSS } from "react-native-css/jest";
import { useCssElement, vars } from "react-native-css/native";

import { keepProvider } from "../../utilities/keep-provider";

const mounted = jest.fn();

afterEach(() => {
  jest.restoreAllMocks();
});

beforeEach(() => {
  mounted.mockClear();
  registerCSS(`
    .base { flex: 1 }
    .red { color: red }
    .blue { --color: blue }
    .green { --color: green }
    .var { color: var(--color) }
    .container { container-name: list }
  `);
});

function Row() {
  useEffect(() => {
    mounted();
  }, []);
  return <Text testID="row" className="var" />;
}

const row = <Row />;
const data = [1];
const renderItem = () => row;

const lists = [
  ["ScrollView", (props: object) => <ScrollView {...props}>{row}</ScrollView>],
  [
    "FlatList",
    (props: object) => (
      <FlatList {...props} data={data} renderItem={renderItem} />
    ),
  ],
  [
    "VirtualizedList",
    (props: object) => (
      <VirtualizedList
        {...props}
        data={data}
        getItem={(items: number[], index: number) => items[index]}
        getItemCount={(items: number[]) => items.length}
        renderItem={renderItem}
      />
    ),
  ],
  [
    // As `globalClassNamePolyfill` does, className reaches the inner ScrollView
    "SectionList",
    (props: object) => (
      <RNSectionList
        {...props}
        sections={[{ data }]}
        renderItem={renderItem}
        renderScrollComponent={(scrollProps) => <ScrollView {...scrollProps} />}
      />
    ),
  ],
] as const;

describe.each(lists)("%s", (_name, list) => {
  test.each([
    ["a text colour", {}, { className: "red" }],
    ["a second class", { className: "base" }, { className: "base red" }],
    ["a variable", { className: "base" }, { className: "base blue" }],
    ["vars()", {}, { style: vars({ "--color": "blue" }) }],
    ["a content container class", {}, { contentContainerClassName: "blue" }],
    ["an inline direction", {}, { style: { direction: "rtl" } }],
    [
      "a variable beside a container",
      { className: "container" },
      { className: "container blue" },
    ],
  ])("keeps its children when %s is added and removed", (_, before, after) => {
    // Every list renders one, and it holds the scroll position
    const instance = () =>
      screen.UNSAFE_getByType(RNScrollView as ComponentType<object>)
        .instance as unknown;

    const log = jest.spyOn(console, "log").mockImplementation();
    render(list(before));
    const first = instance();

    for (const props of [after, before, after]) {
      screen.rerender(list(props));
      // A failing toBe(first) runs Jest out of memory printing the diff
      expect(instance() === first).toBe(true);
    }

    expect(mounted).toHaveBeenCalledTimes(1);
    // Nothing remounted, so there is nothing to warn about
    expect(log).not.toHaveBeenCalled();
  });

  test("still warns about a container added later", () => {
    const log = jest.spyOn(console, "log").mockImplementation();
    render(list({ className: "base" }));
    screen.rerender(list({ className: "container blue" }));
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("added or removed a container"),
    );
  });
});

test("passes on the inherited variables as they change", () => {
  const tree = (className: string) => (
    <View className={className}>
      <ScrollView>{row}</ScrollView>
    </View>
  );

  render(tree("blue"));
  expect(screen.getByTestId("row")).toHaveStyle({ color: "blue" });

  screen.rerender(tree("green"));
  expect(screen.getByTestId("row")).toHaveStyle({ color: "green" });
  expect(mounted).toHaveBeenCalledTimes(1);
});

test("its own variables reach rows that stay mounted", () => {
  const tree = (className?: string) => (
    <View className="blue">
      <ScrollView className={className}>{row}</ScrollView>
    </View>
  );

  render(tree());
  screen.rerender(tree("green"));
  expect(screen.getByTestId("row")).toHaveStyle({ color: "green" });

  screen.rerender(tree());
  expect(screen.getByTestId("row")).toHaveStyle({ color: "blue" });
  expect(mounted).toHaveBeenCalledTimes(1);
});

test("does not rerender its children when nothing changed", () => {
  const rendered = jest.fn();
  const profiled: ReactElement = (
    <Profiler id="row" onRender={rendered}>
      {row}
    </Profiler>
  );
  const tree = (className: string) => (
    <View className="blue">
      <ScrollView className={className}>{profiled}</ScrollView>
    </View>
  );

  render(tree("base"));
  rendered.mockClear();

  screen.rerender(tree("base"));
  screen.rerender(tree(""));

  expect(rendered).not.toHaveBeenCalled();
});

test("a removed inline direction doesn't stop inherited variables from updating", () => {
  const tree = (className: string, style?: object) => (
    <View className={className}>
      <ScrollView style={style}>{row}</ScrollView>
    </View>
  );

  render(tree("blue", { direction: "rtl" }));
  screen.rerender(tree("blue"));
  screen.rerender(tree("green"));
  expect(screen.getByTestId("row")).toHaveStyle({ color: "green" });
  expect(mounted).toHaveBeenCalledTimes(1);
});

test("a component with a single className prop keeps its children too", () => {
  const log = jest.spyOn(console, "log").mockImplementation();
  const mapping = keepProvider({ className: "style" } as const);
  function List(props: { className?: string }) {
    return useCssElement(RNView, { ...props, children: row }, mapping);
  }

  render(<List />);
  for (const className of ["base", "red", "base red", undefined]) {
    screen.rerender(<List className={className} />);
  }
  expect(mounted).toHaveBeenCalledTimes(1);
  expect(log).not.toHaveBeenCalled();
});

// `contentContainerStyle` is a view inside the one `style` sets, so it inherits variables and doesn't hand them up
test.each([
  ["only the content container sets it", "read", "two", 9, 2],
  ["the content container inherits it", "one", "read", 1, 1],
  ["each sets its own", "one read", "two read", 1, 2],
])("a variable where %s", (_, className, contentClassName, outer, inner) => {
  registerCSS(`
    .one { --size: 1px }
    .two { --size: 2px }
    .read { width: var(--size, 9px) }
  `);

  render(
    <ScrollView
      testID="list"
      className={className}
      contentContainerClassName={contentClassName}
    >
      <View testID="child" className="read" />
    </ScrollView>,
  );

  const list = screen.UNSAFE_getByType(RNScrollView as ComponentType<object>)
    .props as { style?: object; contentContainerStyle?: object };

  // With no class of its own that reads it, a style has no width
  expect(list.style).toStrictEqual(
    className === "one" ? undefined : { width: outer },
  );
  expect(list.contentContainerStyle).toStrictEqual(
    contentClassName === "two" ? undefined : { width: inner },
  );
  // Children are inside both, so the content container's value reaches them
  expect(screen.getByTestId("child")).toHaveStyle({
    width: contentClassName === "read" ? 1 : 2,
  });
});

test("the content container's font size, colour and transform variables stay in it", () => {
  registerCSS(`
    .outer { letter-spacing: .1em; border-color: currentcolor }
    .inner { font-size: 20px; color: red; --size: 2px; letter-spacing: .1em; border-color: currentcolor; translate: var(--size) }
    .outer-move { translate: var(--size, 9px) }
  `);

  render(
    <ScrollView
      className="outer outer-move"
      contentContainerClassName="inner"
    />,
  );

  const list = screen.UNSAFE_getByType(RNScrollView as ComponentType<object>)
    .props as { style: object; contentContainerStyle: object };

  expect(list.style).toMatchObject({
    letterSpacing: 1.4,
    transform: [{ translateX: 9 }, { translateY: 0 }],
  });
  expect(list.style).not.toHaveProperty("borderColor", "#f00");
  expect(list.contentContainerStyle).toMatchObject({
    letterSpacing: 2,
    borderColor: "#f00",
    transform: [{ translateX: 2 }, { translateY: 0 }],
  });
});

test("vars() still wins over the content container's classes", () => {
  registerCSS(`
    .one { --size: 1px }
    .two { --size: 2px; width: var(--size) }
  `);

  render(
    <ScrollView
      contentContainerClassName="two"
      contentContainerStyle={vars({ "--size": "3px" })}
    />,
  );

  const list = screen.UNSAFE_getByType(RNScrollView as ComponentType<object>)
    .props as { contentContainerStyle: object };
  expect(list.contentContainerStyle).toStrictEqual({ width: 3 });
});
