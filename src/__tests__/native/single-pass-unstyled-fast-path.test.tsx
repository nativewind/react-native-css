import { createRef, StrictMode } from "react";
import type { View as RNView } from "react-native";

import { fireEvent, render, screen } from "@testing-library/react-native";
import { styled, VariableContextProvider } from "react-native-css";
import { Text } from "react-native-css/components/Text";
import { View } from "react-native-css/components/View";
import { registerCSS } from "react-native-css/jest";
import { vars } from "react-native-css/native";

import * as useNativeCssModule from "../../native/react/useNativeCss";
import { stylesFamily } from "../../native/styles";

test("className toggles and VariableContextProvider updates render in a single pass without double renders", () => {
  registerCSS(`
    .a { padding: 8px; background-color: var(--bg); }
    .b { padding: 16px; background-color: var(--bg); }
  `);

  const spy = jest.spyOn(useNativeCssModule, "useNativeCss");
  try {
    const light = { "--bg": "#00a8ff" };
    const dark = { "--bg": "#273c75" };

    const tree = render(
      <VariableContextProvider value={light}>
        <View testID="box" className="a" />
      </VariableContextProvider>,
    );
    expect(screen.getByTestId("box").props.style).toStrictEqual({
      padding: 8,
      backgroundColor: "#00a8ff",
    });

    spy.mockClear();
    tree.rerender(
      <VariableContextProvider value={light}>
        <View testID="box" className="b" />
      </VariableContextProvider>,
    );
    expect(spy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("box").props.style).toStrictEqual({
      padding: 16,
      backgroundColor: "#00a8ff",
    });

    spy.mockClear();
    tree.rerender(
      <VariableContextProvider value={dark}>
        <View testID="box" className="b" />
      </VariableContextProvider>,
    );
    expect(spy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("box").props.style).toStrictEqual({
      padding: 16,
      backgroundColor: "#273c75",
    });

    tree.unmount();
  } finally {
    spy.mockRestore();
  }
});

test("unstyled fast path upgrades to styled while preserving host ref and StrictMode cleanup", () => {
  registerCSS(`.bg-blue { background-color: #0000ff; }`);
  stylesFamily.clear();
  const ref = createRef<RNView>();
  const errorSpy = jest
    .spyOn(console, "error")
    .mockImplementation(() => undefined);
  const logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);

  try {
    const tree = render(
      <StrictMode>
        <View ref={ref} testID="box" />
      </StrictMode>,
    );
    const initialInstance = ref.current;
    expect(screen.getByTestId("box").props.style).toBeUndefined();
    expect(stylesFamily.size()).toBe(0);

    tree.rerender(
      <StrictMode>
        <View ref={ref} testID="box" className="bg-blue" />
      </StrictMode>,
    );
    expect(ref.current).toBe(initialInstance);
    expect(screen.getByTestId("box").props.style).toStrictEqual({
      backgroundColor: "#00f",
    });
    expect(stylesFamily.size()).toBe(1);
    expect(errorSpy).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();

    tree.unmount();
    expect(stylesFamily.size()).toBe(0);
  } finally {
    errorSpy.mockRestore();
    logSpy.mockRestore();
  }
});

test("an unstyled View with onPress still renders a Pressable, and keeps it when styled", () => {
  registerCSS(`.bg-blue { background-color: #0000ff; }`);
  const onPress = jest.fn();
  const ref = createRef<RNView>();
  // @ts-expect-error onPress is not a View prop
  const unstyled = <View ref={ref} testID="box" onPress={onPress} />;
  const tree = render(unstyled);
  fireEvent.press(screen.getByTestId("box"));
  expect(screen.getByTestId("box").props.onClick).toBeDefined();
  expect(onPress).toHaveBeenCalledTimes(1);

  const instance = ref.current;
  tree.rerender(
    // @ts-expect-error onPress is not a View prop
    <View ref={ref} testID="box" onPress={onPress} className="bg-blue" />,
  );
  expect(ref.current).toBe(instance);
  tree.unmount();
});

test.each([
  ["className: style", { className: "style" }],
  ["style: true", { style: true }],
] as const)(
  "an unstyled component mapped with %s receives its props unchanged",
  (_name, mapping) => {
    let received: object | undefined;
    const Probe = styled(
      (props: object) => {
        received = props;
        return null;
      },
      mapping as { style: true },
    );
    render(
      <Probe {...{ testID: "box", style: undefined, extra: undefined }} />,
    );
    expect(Object.keys(received ?? {})).toStrictEqual([
      "testID",
      "style",
      "extra",
    ]);
  },
);

test("an inline style alone is passed through as it is, without reading any context", () => {
  const style = { flex: 1 };
  const received: unknown[] = [];
  const Probe = styled(
    (props: { style?: object }) => {
      received.push(props.style);
      return null;
    },
    { className: "style" },
  );
  // The same element both times, so only a context read can render it again
  const probe = <Probe style={style} />;

  const tree = render(
    <VariableContextProvider value={{ "--a": "1" }}>
      {probe}
    </VariableContextProvider>,
  );
  tree.rerender(
    <VariableContextProvider value={{ "--a": "2" }}>
      {probe}
    </VariableContextProvider>,
  );

  expect(received).toHaveLength(1);
  expect(received[0]).toBe(style);
});

test("an element can move between an inline style, a className and vars()", () => {
  registerCSS(`
    .box { padding: 8px; }
    .label { color: var(--fg, black); }
  `);
  const ref = createRef<RNView>();
  const log = jest.spyOn(console, "log").mockImplementation(() => undefined);
  const box = (props: { className?: string; style?: object }) => (
    <View ref={ref} testID="box" {...props}>
      <Text testID="label" className="label" />
    </View>
  );
  const styleOf = (id: string): unknown => screen.getByTestId(id).props.style;

  try {
    const tree = render(box({ style: { flex: 1 } }));
    const instance = ref.current;

    tree.rerender(box({ className: "box", style: { flex: 1 } }));
    expect(styleOf("box")).toStrictEqual([{ padding: 8 }, { flex: 1 }]);

    tree.rerender(box({ style: { flex: 2 } }));
    expect(styleOf("box")).toStrictEqual({ flex: 2 });
    expect(ref.current).toBe(instance);
    expect(log).not.toHaveBeenCalled();

    tree.rerender(box({ style: [{ flex: 3 }, vars({ "--fg": "red" })] }));
    expect(styleOf("box")).toStrictEqual([{ flex: 3 }]);
    expect(styleOf("label")).toStrictEqual({ color: "red" });

    // Too deeply nested to publish, but still kept off the component
    tree.rerender(box({ style: [[{ flex: 4 }, vars({ "--fg": "blue" })]] }));
    expect(styleOf("box")).toStrictEqual([[{ flex: 4 }]]);
    expect(styleOf("label")).toStrictEqual({ color: "black" });
  } finally {
    log.mockRestore();
  }
});
