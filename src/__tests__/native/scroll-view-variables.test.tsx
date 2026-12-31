import {
  Profiler,
  useEffect,
  type ComponentType,
  type ReactElement,
} from "react";
import {
  FlatList as RNFlatList,
  ImageBackground as RNImageBackground,
  KeyboardAvoidingView as RNKeyboardAvoidingView,
  ScrollView as RNScrollView,
  SectionList as RNSectionList,
  View as RNView,
} from "react-native";

import { render, screen } from "@testing-library/react-native";
import { FlatList } from "react-native-css/components/FlatList";
import { ImageBackground } from "react-native-css/components/ImageBackground";
import { KeyboardAvoidingView } from "react-native-css/components/KeyboardAvoidingView";
import { ScrollView } from "react-native-css/components/ScrollView";
import { Text } from "react-native-css/components/Text";
import { View } from "react-native-css/components/View";
import { VirtualizedList } from "react-native-css/components/VirtualizedList";
import { registerCSS } from "react-native-css/jest";
import { styled, useCssElement, vars } from "react-native-css/native";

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
  ["only the content container sets it", "read", "two read", 9, 2],
  ["the content container inherits it", "one read", "read", 1, 1],
  ["each sets its own", "one read", "two read", 1, 2],
])("a variable where %s", (_, className, contentClassName, outer, inner) => {
  // .one is more specific, but the content container's own value still wins inside it
  registerCSS(`
    .one.one { --size: 1px }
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

  expect(list.style).toStrictEqual({ width: outer });
  expect(list.contentContainerStyle).toStrictEqual({ width: inner });
  // Children are inside both, so the content container's value reaches them
  expect(screen.getByTestId("child")).toHaveStyle({ width: inner });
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
  // Declared twice, as the compiler inlines a variable with one value
  registerCSS(`
    .one { --size: 1px }
    .two { --size: 2px; width: var(--size) }
  `);

  render(
    <>
      <ScrollView
        contentContainerClassName="two"
        contentContainerStyle={vars({ "--size": "3px" })}
      />
      <ScrollView
        style={vars({ "--size": "3px" })}
        contentContainerClassName="two"
      />
    </>,
  );

  for (const list of screen.UNSAFE_getAllByType(
    RNScrollView as ComponentType<object>,
  )) {
    expect(list.props).toHaveProperty("contentContainerStyle", { width: 3 });
  }
});

test("two targets inside style don't see each other's variables", () => {
  registerCSS(`
    .one { --size: 1px }
    .two { --size: 2px }
    .read { width: var(--size) }
  `);

  render(
    <FlatList
      data={[]}
      renderItem={null}
      className="one"
      contentContainerClassName="two read"
      ListHeaderComponentClassName="read"
    />,
  );

  expect(
    screen.UNSAFE_getByType(RNFlatList as ComponentType<object>).props,
  ).toMatchObject({
    contentContainerStyle: { width: 2 },
    ListHeaderComponentStyle: { width: 1 },
  });
});

test("an animation shorthand reads its own target's variables", () => {
  registerCSS(`
    .one.one { --time: 1s }
    .two { --time: 2s }
    .fade { animation: fade var(--time) }
    @keyframes fade { to { opacity: 1 } }
  `);

  render(
    <ScrollView className="one fade" contentContainerClassName="two fade" />,
  );

  const { props } = screen.UNSAFE_getByType(
    RNScrollView as ComponentType<object>,
  );
  expect(props).toHaveProperty("jestInlineStyle.animationDuration", 1000);
  expect(props).toHaveProperty("contentContainerStyle.animationDuration", 2000);
});

test("vars() doesn't override a variable named after an object method", () => {
  registerCSS(`
    .one { --toString: 1px }
    .two { --toString: 2px; width: var(--toString) }
  `);

  render(
    <ScrollView
      style={vars({ "--size": "3px" })}
      contentContainerClassName="two"
    />,
  );

  expect(
    screen.UNSAFE_getByType(RNScrollView as ComponentType<object>).props,
  ).toHaveProperty("contentContainerStyle", { width: 2 });
});

// These set a prop of the component itself, so every target's rules compete for it
test("a target that declares variables doesn't win a shared prop out of order", () => {
  registerCSS(`
    .cover.cover { object-fit: cover }
    .contain { object-fit: contain; font-size: 20px }
  `);

  render(
    <ImageBackground
      source={{}}
      className="cover"
      imageClassName="contain"
      testID="image"
    />,
  );

  expect(
    screen.UNSAFE_getByType(RNImageBackground as ComponentType<object>).props,
  ).toHaveProperty("contentFit", "cover");
});

test("a ::selection background wins over a color from another target", () => {
  registerCSS(`
    .highlight::selection { background-color: red }
    .text::selection { color: blue }
  `);

  render(<ScrollView className="highlight" contentContainerClassName="text" />);

  expect(
    screen.UNSAFE_getByType(RNScrollView as ComponentType<object>).props,
  ).toHaveProperty("selectionColor", "#f00");
});

test("a target's ::selection doesn't read another's ::selection variables", () => {
  registerCSS(`
    .one::selection { --highlight: red }
    .two::selection { --highlight: blue }
    .read::selection { color: var(--highlight, green) }
  `);

  render(<ScrollView className="one" contentContainerClassName="read" />);

  expect(
    screen.UNSAFE_getByType(RNScrollView as ComponentType<object>).props,
  ).toHaveProperty("selectionColor", "green");
});

test.each([
  ["its ::selection variables", ".other::selection { --highlight: blue }"],
  ["its own variables", ".other { --highlight: blue }"],
  ["its ::selection color", ".other::selection { color: blue }"],
  ["its color", ".other { color: blue }"],
])("a ::selection background doesn't read another target's: %s", (_, css) => {
  registerCSS(`
    .tint::selection { --highlight: currentcolor }
    .highlight { color: red }
    .highlight::selection { background-color: var(--highlight, currentcolor) }
    ${css}
  `);

  render(
    <ScrollView className="highlight" contentContainerClassName="other" />,
  );

  expect(
    screen.UNSAFE_getByType(RNScrollView as ComponentType<object>).props,
  ).toHaveProperty("selectionColor", "#f00");
});

const registerSize = (css: string, inlineVariables?: false) => {
  registerCSS(
    `
      @property --size { syntax: "*"; inherits: false; }
      @property --start { syntax: "*"; inherits: false; initial-value: 5px; }
      ${css}
    `,
    { inlineVariables },
  );
};

const listProps = () =>
  screen.UNSAFE_getByType(RNScrollView as ComponentType<object>).props as {
    style?: object;
    contentContainerStyle?: object;
  };

describe.each([
  ["inlined", undefined],
  ["kept", false],
] as const)(
  "a variable that doesn't inherit, %s",
  (_, inlineVariables: false | undefined) => {
    const register = (css: string) => {
      registerSize(css, inlineVariables);
    };

    test.each([
      ["has no value in it", "", { width: 9 }],
      ["can be set by the content container", "two", { width: 2 }],
    ])("%s", (_name, contentClassName, expected) => {
      register(`
        .one { --size: 1px }
        .two { --size: 2px }
        .read { width: var(--size, 9px) }
      `);

      render(
        <ScrollView
          className="one read"
          contentContainerClassName={`read ${contentClassName}`}
        />,
      );

      expect(listProps().style).toStrictEqual({ width: 1 });
      expect(listProps().contentContainerStyle).toStrictEqual(expected);
    });

    test("takes its initial value in the content container", () => {
      register(`
        .one { --start: 1px }
        .read { width: var(--start) }
      `);

      render(
        <ScrollView className="one read" contentContainerClassName="read" />,
      );

      expect(listProps().style).toStrictEqual({ width: 1 });
      expect(listProps().contentContainerStyle).toStrictEqual({ width: 5 });
    });

    test("is still the element's for an inheriting variable that reads it", () => {
      register(`
        .one { --size: 1px; --outer: var(--size) }
        .two { --size: 2px; width: var(--outer) }
      `);

      render(<ScrollView className="one" contentContainerClassName="two" />);

      expect(listProps().contentContainerStyle).toStrictEqual({ width: 1 });
    });

    test.each([
      ["its initial value", "var(--start)", 5],
      ["its initial value, not the fallback", "var(--start, 3px)", 5],
      ["the fallback without one", "var(--size, 3px)", 3],
    ])("set to initial gives what reads it %s", (_name, outer, width) => {
      register(`
        .one { --start: initial; --size: initial; --outer: ${outer} }
        .two { --start: 1px; --size: 1px }
        .read { width: var(--outer, 9px) }
      `);

      render(
        <ScrollView className="one" contentContainerClassName="read">
          <View testID="child" className="read" />
        </ScrollView>,
      );

      expect(listProps().contentContainerStyle).toStrictEqual({ width });
      expect(screen.getByTestId("child")).toHaveStyle({ width });
    });

    test("without a value makes what reads it invalid, rather than the ancestor's", () => {
      register(`
        .ancestor { --outer: 50px }
        .one { --outer: var(--size) }
        .two { --size: 2px }
        .read { width: var(--outer, 9px) }
      `);

      render(
        <View className="ancestor">
          <ScrollView className="one" contentContainerClassName="two read" />
        </View>,
      );

      expect(listProps().contentContainerStyle).toStrictEqual({ width: 9 });
    });

    test("can be named after an object method", () => {
      register(`
        @property --toString { syntax: "*"; inherits: false; }
        .one { --outer: var(--toString, 9px) }
        .read { width: var(--outer, 7px) }
      `);

      render(<ScrollView className="one" contentContainerClassName="read" />);

      expect(listProps().contentContainerStyle).toStrictEqual({ width: 9 });
    });

    // left and start are different sides right-to-left, so neither padding replaces the other
    test.each([
      ["doesn't inherit", "false", "", "left start"],
      ["is the content container's own too", "true", "ltr", "left start"],
      ["doesn't inherit, and a shorthand splits", "false", "", "split"],
    ])(
      "sets the element's direction, when it %s",
      (_name, inheriting, own, contentClassName) => {
        register(`
          @property --dir { syntax: "*"; inherits: ${inheriting}; }
          .rtl { --dir: rtl; direction: var(--dir) }
          .ltr { --dir: ltr }
          .one { --sides: 10px 0 }
          .two { --sides: 0 10px }
          .left { padding-left: 10px }
          .start { padding-inline-start: 20px }
          .split { padding: var(--sides); padding-inline-start: 20px }
        `);

        render(
          <ScrollView
            className="rtl"
            contentContainerClassName={`two ${own} ${contentClassName}`}
          />,
        );

        expect(listProps().contentContainerStyle).toMatchObject({
          paddingLeft: 10,
          paddingInlineStart: 20,
        });
      },
    );

    test.each(["", "read"])(
      "stays out of the content container's ::selection, with class '%s'",
      (contentClassName) => {
        register(`
          .one { --size: red }
          .two { --size: green }
          .read { opacity: 1 }
          .highlight::selection { background-color: var(--size, blue) }
        `);

        render(
          <ScrollView
            className="one"
            contentContainerClassName={`highlight ${contentClassName}`}
          />,
        );

        expect(listProps()).toHaveProperty("selectionColor", "blue");
      },
    );

    test("follows the class names on a rerender", () => {
      register(`
        .one { --size: 1px }
        .two { --size: 2px }
        .read { width: var(--size, 9px) }
      `);

      const tree = (className: string, contentClassName: string) => (
        <ScrollView
          className={className}
          contentContainerClassName={contentClassName}
        />
      );

      render(tree("read", "read"));
      expect(listProps().contentContainerStyle).toStrictEqual({ width: 9 });

      screen.rerender(tree("one read", "read"));
      expect(listProps().style).toStrictEqual({ width: 1 });
      expect(listProps().contentContainerStyle).toStrictEqual({ width: 9 });

      screen.rerender(tree("one read", "two read"));
      expect(listProps().contentContainerStyle).toStrictEqual({ width: 2 });

      screen.rerender(tree("one read", "read"));
      expect(listProps().contentContainerStyle).toStrictEqual({ width: 9 });
    });
  },
);

test("vars() still reaches the content container with a variable that doesn't inherit", () => {
  registerSize(`
    .one { --size: 1px }
    .read { width: var(--size, 9px) }
  `);

  render(
    <ScrollView
      className="one"
      style={vars({ "--size": "3px" })}
      contentContainerClassName="read"
    />,
  );

  expect(listProps().contentContainerStyle).toStrictEqual({ width: 3 });
});

// "1px" is also what the class sets
test.each(["3px", "1px"])(
  "an !important class that beats vars() keeps its variables on the element, with %s in vars()",
  (size) => {
    registerSize(`
    .one { --size: 1px !important; --outer: var(--size) !important }
    .two { --size: 2px }
    .read { width: var(--size, 9px); height: var(--outer) }
  `);

    render(
      <ScrollView
        className="one"
        style={vars({ "--size": size, "--outer": "4px" })}
        contentContainerClassName="read"
      />,
    );

    expect(listProps().contentContainerStyle).toStrictEqual({
      width: 9,
      height: 1,
    });
  },
);

test("an ancestor's variable that doesn't inherit stays out of every target", () => {
  registerSize(`
    .one { --size: 1px }
    .read { width: var(--size, 9px) }
  `);

  render(
    <View className="one">
      <ScrollView className="read" contentContainerClassName="read" />
    </View>,
  );

  expect(listProps().style).toStrictEqual({ width: 9 });
  expect(listProps().contentContainerStyle).toStrictEqual({ width: 9 });
});

test.each([
  [
    "KeyboardAvoidingView",
    KeyboardAvoidingView,
    RNKeyboardAvoidingView,
    "contentContainer",
  ],
  ["FlatList", FlatList, RNFlatList, "columnWrapper"],
  ["ImageBackground", ImageBackground, RNImageBackground, "image"],
] as const)("%s keeps them on the element", (_name, styled_, host, target) => {
  registerSize(`
    .one { --size: 1px }
    .read { width: var(--size, 9px) }
  `);
  const Component = styled_ as ComponentType<object>;

  render(
    <Component
      {...{
        data: [],
        renderItem: null,
        numColumns: 2,
        behavior: "position",
        source: {},
        className: "one read",
        [`${target}ClassName`]: "read",
      }}
    />,
  );

  expect(
    screen.UNSAFE_getByType(host as ComponentType<object>).props,
  ).toMatchObject({ [`${target}Style`]: { width: 9 } });
});

test("styled() leaves them out of a style prop, but not out of another prop", () => {
  registerSize(`
    .one { --size: 1px }
    .read { width: var(--size, 9px) }
  `);
  const mapping = {
    className: "style",
    labelClassName: "labelStyle",
    inputClassName: "inputProps.style",
    hitClassName: "hitSlop",
  } as const;
  const Component = (_: Record<string, unknown>) => null;
  const Styled = styled(
    Component,
    mapping as Record<string, string>,
  ) as ComponentType<Record<string, string>>;

  render(
    <Styled
      className="one read"
      labelClassName="read"
      inputClassName="read"
      hitClassName="read"
    />,
  );

  expect(screen.UNSAFE_getByType(Component).props).toMatchObject({
    style: { width: 1 },
    labelStyle: { width: 9 },
    inputProps: { style: { width: 9 } },
    hitSlop: { width: 1 },
  });
});
