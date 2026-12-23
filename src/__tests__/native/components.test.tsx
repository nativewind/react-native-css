import { createRef, useEffect } from "react";
import {
  Button as RNButton,
  KeyboardAvoidingView as RNKeyboardAvoidingView,
  SectionList as RNSectionList,
  TextInput as RNTextInput,
  View as RNView,
  StyleSheet,
  type ButtonProps,
  type TextInputProps,
} from "react-native";

import { render } from "@testing-library/react-native";
import { ScrollView, SectionList, View } from "react-native-css/components";
import { copyComponentProperties } from "react-native-css/components/copyComponentProperties";
import { KeyboardAvoidingView } from "react-native-css/components/KeyboardAvoidingView";
import { TextInput } from "react-native-css/components/TextInput";
import { registerCSS, testID } from "react-native-css/jest";
import { useCssElement, vars } from "react-native-css/native";
import type {
  StyledConfiguration,
  StyledProps,
} from "react-native-css/runtime.types";

test("Component preserves props when mapping specifies 'target: false'", () => {
  registerCSS(`.sign-in { color: orange; }`);

  const mapping: StyledConfiguration<typeof RNButton> = {
    className: {
      target: false,
      nativeStyleMapping: {
        color: "color",
      },
    },
  };

  const Button = copyComponentProperties(
    RNButton,
    (props: StyledProps<ButtonProps, typeof mapping>) => {
      return useCssElement(RNButton, props, mapping);
    },
  );

  const onPress = jest.fn();

  const result = render(
    <Button
      testID={testID}
      className="sign-in"
      title="Sign In"
      onPress={onPress}
    />,
  );

  expect(result.getByText("Sign In")).toBeTruthy();

  const renderedElement = result.getByTestId(testID);
  const renderedProps = renderedElement.props;

  expect(renderedProps.testID).toBe(testID);
  expect(renderedProps).not.toHaveProperty("className");

  // the <Text> element in the RN button
  // should apply an orange color to the element (because of the "sign-in" className)
  const titleElement = result.getByText("Sign In");
  expect(titleElement.props.style).toBeInstanceOf(Array);
  expect(titleElement.props.style).toHaveLength(2);
  expect(titleElement.props.style[1]).toEqual({ color: "#ffa500" });
});

test("nativeStyleMapping with boolean true extracts style prop using key name", () => {
  registerCSS(`.text-center { text-align: center; }`);

  const component = render(
    <TextInput testID={testID} className="text-center" />,
  ).getByTestId(testID);

  // textAlign should be extracted from style and mapped to the textAlign prop
  expect(component.props.textAlign).toBe("center");
  expect(component.props.style).not.toHaveProperty("textAlign");
});

test("nativeStyleMapping with boolean true works alongside other styles", () => {
  registerCSS(`
    .text-center { text-align: center; }
    .text-red { color: red; }
  `);

  const component = render(
    <TextInput testID={testID} className="text-center text-red" />,
  ).getByTestId(testID);

  // textAlign extracted to prop, color stays in style
  expect(component.props.textAlign).toBe("center");
  expect(component.props.style).toStrictEqual({ color: "#f00" });
});

test("nativeStyleMapping with boolean true takes an !important class's value over the element's", () => {
  registerCSS(`.text-center { text-align: center !important; }`);

  const component = render(
    <TextInput testID={testID} className="text-center" textAlign="left" />,
  ).getByTestId(testID);

  expect(component.props.textAlign).toBe("center");
});

test("nativeStyleMapping with boolean true on custom component", () => {
  registerCSS(`.text-right { text-align: right; }`);

  const mapping: StyledConfiguration<typeof RNTextInput> = {
    className: {
      target: "style",
      nativeStyleMapping: {
        textAlign: true,
      },
    },
  };

  const StyledTextInput = copyComponentProperties(
    RNTextInput,
    (props: StyledProps<TextInputProps, typeof mapping>) => {
      return useCssElement(RNTextInput, props, mapping);
    },
  );

  const component = render(
    <StyledTextInput testID={testID} className="text-right" />,
  ).getByTestId(testID);

  expect(component.props.textAlign).toBe("right");
  expect(component.props.style).not.toHaveProperty("textAlign");
});

test("KeyboardAvoidingView maps content classes through replacement, removal, and restoration", () => {
  registerCSS(
    `.first-content { padding: 12px; } .second-content { padding: 24px; }`,
  );
  const contentStyle = Object.freeze({ opacity: 0.5 });
  const result = render(
    <KeyboardAvoidingView behavior="position">
      <View testID="keyboard-child" />
    </KeyboardAvoidingView>,
  );
  for (const [className, padding] of [
    ["first-content", 12],
    ["second-content", 24],
    [undefined, undefined],
    ["first-content", 12],
  ] as const) {
    result.rerender(
      <KeyboardAvoidingView
        behavior="position"
        contentContainerClassName={className}
        contentContainerStyle={contentStyle}
      >
        <View testID="keyboard-child" />
      </KeyboardAvoidingView>,
    );
    const inner = result.UNSAFE_getByType(RNKeyboardAvoidingView);
    const style = StyleSheet.flatten(inner.props.contentContainerStyle);
    expect(style.padding).toBe(padding);
    expect(style.opacity).toBe(0.5);
    expect(contentStyle).toEqual({ opacity: 0.5 });
  }
});

test("SectionList applies its header and footer classes, and leaves the rest to its ScrollView", () => {
  registerCSS(`.header { padding: 2px; } .footer { padding: 3px; }`);
  const ref = createRef<RNSectionList>();

  const result = render(
    <SectionList
      ref={ref}
      sections={[]}
      className="list"
      contentContainerClassName="content"
      ListHeaderComponent={<View />}
      ListHeaderComponentClassName="header"
      ListHeaderComponentStyle={{ flexGrow: 1 }}
      ListFooterComponent={View}
      ListFooterComponentClassName="footer"
    />,
  );
  const { props } = result.UNSAFE_getByType(RNSectionList);

  expect(props.className).toBe("list");
  expect(props.style).toBeUndefined();
  expect(props.contentContainerClassName).toBe("content");
  expect(props.contentContainerStyle).toBeUndefined();
  expect(props.ListHeaderComponentStyle).toStrictEqual([
    { padding: 2 },
    { flexGrow: 1 },
  ]);
  expect(props.ListFooterComponentStyle).toStrictEqual({ padding: 3 });
  expect(typeof ref.current?.scrollToLocation).toBe("function");
});

test("a SectionList header class reaches the header and not the rows", () => {
  registerCSS(
    `.header { padding: 2px; } .red { color: red; } .current { border-color: currentColor; }`,
  );
  let mounts = 0;
  function Row() {
    useEffect(() => {
      mounts++;
    }, []);
    return <View testID="row" className="current" />;
  }
  const list = (className: string) => (
    <SectionList
      sections={[{ data: [1] }]}
      renderItem={() => <Row />}
      ListHeaderComponent={<View testID="header" className="current" />}
      ListHeaderComponentClassName={className}
    />
  );

  const result = render(list("header"));
  const instance = result.UNSAFE_getByType(RNSectionList).instance as unknown;
  const row = result.getByTestId("row").props.style as unknown;
  result.rerender(list("header red"));

  expect(result.getByTestId("header").props.style).toStrictEqual({
    borderColor: "#f00",
  });
  expect(result.getByTestId("row").props.style).toStrictEqual(row);
  expect(result.UNSAFE_getByType(RNSectionList).instance).toBe(instance);
  expect(mounts).toBe(1);
});

test("a SectionList header reads the list's variables next to its own class's", () => {
  registerCSS(
    `.red { color: red; } .own { --fg: red; background-color: var(--fg); } .blue { --bg: blue; } .green { --bg: green; } .list { --fg: blue; color: blue; } .child { color: var(--fg); background-color: var(--bg); border-color: currentColor; }`,
  );
  const mounted = jest.fn();
  function Header() {
    useEffect(() => {
      mounted();
    }, []);
    return <View testID="header" className="child" />;
  }
  const list = (className: string, headerClassName?: string) => (
    <SectionList
      sections={[]}
      className={`list ${className}`}
      renderScrollComponent={(props) => <ScrollView {...props} />}
      ListHeaderComponent={Header}
      ListHeaderComponentClassName={headerClassName}
    />
  );
  const style = () => result.getByTestId("header").props.style as unknown;

  const result = render(list("blue"));
  expect(style()).toMatchObject({ color: "blue", backgroundColor: "blue" });
  result.rerender(list("blue", "own"));
  expect(style()).toMatchObject({ color: "red", backgroundColor: "blue" });
  result.rerender(list("green", "own red"));
  expect(style()).toMatchObject({ color: "red", backgroundColor: "green" });
  // The header's class wins over the list's, though its rule comes first
  expect(
    result.UNSAFE_getByType(RNSectionList).props.ListHeaderComponentStyle,
  ).toStrictEqual({ color: "#f00", backgroundColor: "red" });
  expect(mounted).toHaveBeenCalledTimes(1);
});

test.each(["query", "fade", "press", "group"])(
  "a SectionList's own %s class leaves its header's style on React Native's View",
  (className) => {
    registerCSS(
      `.grow { flex-grow: 1; } .query { container-type: inline-size; } .fade { transition: opacity 1s; } .press:active { opacity: 0.5; } .group { container-name: group; --x: 1; }`,
    );
    const result = render(
      <SectionList
        sections={[]}
        className={className}
        ListHeaderComponent={<RNView />}
        ListHeaderComponentClassName="grow"
      />,
    );
    expect(
      result.UNSAFE_getByType(RNSectionList).props.ListHeaderComponentStyle,
    ).toStrictEqual({ flexGrow: 1 });
  },
);

test("changing a SectionList header's style or colour keeps it mounted, without a warning", () => {
  registerCSS(`.red { color: red; }`);
  const log = jest.spyOn(console, "log").mockImplementation(() => undefined);
  const mounted = jest.fn();
  function Header() {
    useEffect(() => {
      mounted();
    }, []);
    return null;
  }
  const list = (props: object) => (
    <SectionList sections={[]} ListHeaderComponent={Header} {...props} />
  );

  const plain = render(list({}));
  plain.rerender(list({ ListHeaderComponentStyle: { opacity: 0.5 } }));
  expect(mounted).toHaveBeenCalledTimes(1);

  const styled = render(list({ ListHeaderComponentClassName: undefined }));
  styled.rerender(list({ ListHeaderComponentClassName: "red" }));
  expect(mounted).toHaveBeenCalledTimes(2);
  expect(log).not.toHaveBeenCalled();
  log.mockRestore();
});

test("vars() in ListHeaderComponentStyle reaches the header without a class", () => {
  registerCSS(`.bg { background-color: var(--c); }`);
  const result = render(
    <SectionList
      sections={[]}
      ListHeaderComponent={<View testID="header" className="bg" />}
      ListHeaderComponentStyle={vars({ "--c": "red" })}
    />,
  );
  expect(result.getByTestId("header").props.style).toStrictEqual({
    backgroundColor: "red",
  });
});

test("a transform in a SectionList header class keeps an inverted list's header upright", () => {
  registerCSS(`.move { transform: translateY(5px); }`);
  const list = (inverted: boolean) => (
    <SectionList
      sections={[]}
      inverted={inverted}
      ListHeaderComponent={<RNView testID="header" />}
      ListHeaderComponentClassName="move"
    />
  );
  const move = { transform: [{ translateY: 5 }] };
  const result = render(list(false));
  const listProps = () => result.UNSAFE_getByType(RNSectionList).props;
  expect(listProps().ListHeaderComponentStyle).toStrictEqual(move);

  result.rerender(list(true));
  expect(listProps().ListHeaderComponentStyle).toBeUndefined();
  expect(
    result.UNSAFE_getAllByType(RNView).map((view) => {
      return view.props.style as unknown;
    }),
  ).toContainEqual(move);
});

test("a SectionList header class with a transition goes on a View of ours", () => {
  registerCSS(
    `.header { padding: 2px; transition-property: opacity; transition-duration: 1s; }`,
  );
  const result = render(
    <SectionList
      sections={[]}
      ListHeaderComponent={<RNView testID="header" />}
      ListHeaderComponentClassName="header"
    />,
  );
  const { props } = result.UNSAFE_getByType(RNSectionList);

  expect(props.ListHeaderComponentStyle).toBeUndefined();
  expect(result.UNSAFE_getByType(View).props).toMatchObject({
    className: "will-change-variable header",
  });
  expect(result.getByTestId("header")).toBeTruthy();
});

test("VirtualizedSectionList applies its header and footer classes", () => {
  registerCSS(`.header { padding: 2px; } .footer { padding: 3px; }`);
  // The entry apps load, where Jest would pick index.ts. React Native leaves
  // this component out of its types.
  const components = jest.requireActual<{
    VirtualizedSectionList: typeof RNSectionList;
  }>("../../components/index.cts");
  const { VirtualizedSectionList } = components;
  const ref = createRef<RNSectionList>();

  const result = render(
    <VirtualizedSectionList
      ref={ref}
      testID={testID}
      sections={[]}
      getItem={() => undefined}
      getItemCount={() => 0}
      className="list"
      ListHeaderComponent={<View />}
      ListHeaderComponentClassName="header"
      ListFooterComponent={<View />}
      ListFooterComponentClassName="footer"
    />,
  );
  const props = result.getByTestId(testID).props as Record<string, unknown>;

  expect(props.className).toBe("list");
  expect(props.ListHeaderComponentStyle).toStrictEqual({ padding: 2 });
  expect(props.ListFooterComponentStyle).toStrictEqual({ padding: 3 });
  expect(typeof ref.current?.scrollToLocation).toBe("function");
  // A new type on each read would remount the list on every render
  expect(components.VirtualizedSectionList).toBe(VirtualizedSectionList);
});
