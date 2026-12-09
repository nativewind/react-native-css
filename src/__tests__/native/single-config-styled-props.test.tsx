import { ScrollView as RNScrollView, type ScrollViewProps } from "react-native";

import { fireEvent, render, screen } from "@testing-library/react-native";
import { vars } from "react-native-css";
import { Pressable } from "react-native-css/components/Pressable";
import { ScrollView } from "react-native-css/components/ScrollView";
import { View } from "react-native-css/components/View";
import { registerCSS } from "react-native-css/jest";
import { useCssElement } from "react-native-css/native";

test("single-config fast path strips className and preserves class styles over empty/undefined/vars inline styles", () => {
  registerCSS(`.card { padding: 12px; background-color: var(--bg, red); }`);

  const tree = render(
    <View
      testID="card"
      className="card"
      style={undefined}
      accessibilityState={{}}
    />,
  );
  const host = screen.getByTestId("card");
  expect("className" in host.props).toBe(false);
  expect(host.props.style).toStrictEqual({
    padding: 12,
    backgroundColor: "red",
  });
  expect(host.props.accessibilityState).toStrictEqual({});

  tree.rerender(<View testID="card" className="card" style={{}} />);
  expect(screen.getByTestId("card").props.style).toStrictEqual({
    padding: 12,
    backgroundColor: "red",
  });

  tree.rerender(
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    <View testID="card" className="card" style={vars({ "--bg": "blue" })} />,
  );
  expect(screen.getByTestId("card").props.style).toStrictEqual({
    padding: 12,
    backgroundColor: "blue",
  });

  // Non-overlapping inline style layers with class style
  tree.rerender(<View testID="card" className="card" style={{ margin: 4 }} />);
  expect(screen.getByTestId("card").props.style).toStrictEqual([
    { padding: 12, backgroundColor: "red" },
    { margin: 4 },
  ]);

  // Completely overlapping inline style overrides class style on ["style"] target
  tree.rerender(
    <View
      testID="card"
      className="card"
      style={{ padding: 20, backgroundColor: "green" }}
    />,
  );
  expect(screen.getByTestId("card").props.style).toStrictEqual({
    padding: 20,
    backgroundColor: "green",
  });

  tree.unmount();
});

test("single-config fast path composes Pressable style callbacks and attaches interaction handlers via bitmask", () => {
  registerCSS(`
    .btn { padding: 8px; }
    .btn-active:active { opacity: 0.5; }
  `);

  const onPressIn = jest.fn();
  const tree = render(
    <Pressable
      testID="btn"
      className="btn"
      onPressIn={onPressIn}
      style={({ pressed }) => ({ margin: pressed ? 2 : 1 })}
    />,
  );

  // No active rule yet: callback still composes with class style
  expect(screen.getByTestId("btn").props.style).toStrictEqual([
    { padding: 8 },
    { margin: 1 },
  ]);

  // Dynamically adding an active: class sets the interaction bitmask and attaches handlers
  tree.rerender(
    <Pressable
      testID="btn"
      className="btn btn-active"
      onPressIn={onPressIn}
      style={({ pressed }) => ({ margin: pressed ? 2 : 1 })}
    />,
  );

  fireEvent(screen.getByTestId("btn"), "pressIn");
  expect(onPressIn).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId("btn").props.style).toStrictEqual([
    { padding: 8, opacity: 0.5 },
    { margin: 1 },
  ]);

  fireEvent(screen.getByTestId("btn"), "pressOut");
  expect(screen.getByTestId("btn").props.style).toStrictEqual([
    { padding: 8 },
    { margin: 1 },
  ]);

  tree.unmount();
});

test("unstyled wrapped View without className or style passes props through cleanly", () => {
  const tree = render(<View testID="plain" accessible={true} />);
  const host = screen.getByTestId("plain");
  expect(host.props.accessible).toBe(true);
  expect(host.props.style).toBeUndefined();
  expect("className" in host.props).toBe(false);
  tree.unmount();
});

test("empty non-target inline object props are preserved across fast and slow merge paths", () => {
  registerCSS(`
    .pad { padding: 12px; }
    .pad-important { padding: 16px !important; }
  `);

  // 1. Single-config !important (deepMergeConfig / mergeDefinedProps)
  const importantTree = render(
    <View
      testID="important"
      className="pad-important"
      style={{}}
      accessibilityState={{}}
    />,
  );
  const importantHost = screen.getByTestId("important");
  expect(importantHost.props.style).toStrictEqual({ padding: 16 });
  expect(importantHost.props.accessibilityState).toStrictEqual({});
  importantTree.unmount();

  // 2. Multi-config ScrollView (deepMergeConfig / mergeDefinedProps)
  const scrollTree = render(
    <ScrollView
      testID="scroll"
      className="pad"
      contentContainerClassName="pad"
      contentContainerStyle={{}}
      accessibilityState={{}}
    />,
  );
  const scrollHost = screen.getByTestId("scroll");
  expect(scrollHost.props.style).toStrictEqual({ padding: 12 });
  expect(scrollHost.props.contentContainerStyle).toStrictEqual({ padding: 12 });
  expect(scrollHost.props.accessibilityState).toStrictEqual({});
  scrollTree.unmount();

  // 3. Single-config non-style target (getSingleConfigStyledProps else branch)
  function CustomScrollView(
    props: ScrollViewProps & { contentContainerClassName?: string },
  ) {
    return useCssElement(RNScrollView, props, {
      contentContainerClassName: "contentContainerStyle",
    });
  }

  const customTree = render(
    <CustomScrollView
      testID="custom"
      contentContainerClassName="pad"
      contentContainerStyle={{}}
      accessibilityState={{}}
    />,
  );
  const customHost = screen.getByTestId("custom");
  expect(customHost.props.contentContainerStyle).toStrictEqual({ padding: 12 });
  expect(customHost.props.accessibilityState).toStrictEqual({});
  customTree.unmount();
});
