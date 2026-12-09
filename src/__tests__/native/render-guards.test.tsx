import { act, render, screen } from "@testing-library/react-native";
import { VariableContextProvider, vars } from "react-native-css";
import { View } from "react-native-css/components/View";
import { registerCSS } from "react-native-css/jest";

import * as rulesModule from "../../native/react/rules";
import * as useNativeCssModule from "../../native/react/useNativeCss";
import * as reactivityModule from "../../native/reactivity";
import { vh, vw } from "../../native/reactivity";

test("plain inline style changes skip updateRules and avoid a double render", () => {
  registerCSS(`.box { padding: 8px; }`);

  const tree = render(
    <View testID="box" className="box" style={{ marginTop: 1 }} />,
  );
  expect(screen.getByTestId("box").props.style).toStrictEqual([
    { padding: 8 },
    { marginTop: 1 },
  ]);

  const updateRulesSpy = jest.spyOn(rulesModule, "updateRules");
  const useNativeCssSpy = jest.spyOn(useNativeCssModule, "useNativeCss");
  try {
    tree.rerender(
      <View testID="box" className="box" style={{ marginTop: 2 }} />,
    );
    expect(updateRulesSpy).not.toHaveBeenCalled();
    expect(useNativeCssSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("box").props.style).toStrictEqual([
      { padding: 8 },
      { marginTop: 2 },
    ]);

    tree.rerender(
      <View
        testID="box"
        className="box"
        style={[{ marginTop: 3 }, { opacity: 0.5 }]}
      />,
    );
    expect(updateRulesSpy).not.toHaveBeenCalled();
    expect(useNativeCssSpy).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("box").props.style).toStrictEqual([
      { padding: 8 },
      [{ marginTop: 3 }, { opacity: 0.5 }],
    ]);
  } finally {
    updateRulesSpy.mockRestore();
    useNativeCssSpy.mockRestore();
    tree.unmount();
  }
});

test("vars() entering, changing, and leaving inline style triggers updateRules", () => {
  registerCSS(`.themed { background-color: var(--bg, gray); }`);

  const tree = render(
    <View testID="themed" className="themed" style={{ marginTop: 1 }} />,
  );
  expect(screen.getByTestId("themed").props.style).toStrictEqual([
    { backgroundColor: "gray" },
    { marginTop: 1 },
  ]);

  // Plain -> vars()
  tree.rerender(
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    <View testID="themed" className="themed" style={vars({ "--bg": "red" })} />,
  );
  expect(screen.getByTestId("themed").props.style).toStrictEqual({
    backgroundColor: "red",
  });

  // vars() -> array containing new vars()
  tree.rerender(
    <View
      testID="themed"
      className="themed"
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      style={[{ marginTop: 4 }, vars({ "--bg": "blue" })]}
    />,
  );
  expect(screen.getByTestId("themed").props.style).toStrictEqual([
    { backgroundColor: "blue" },
    [{ marginTop: 4 }],
  ]);

  // vars() -> plain style again
  tree.rerender(
    <View testID="themed" className="themed" style={{ marginTop: 5 }} />,
  );
  expect(screen.getByTestId("themed").props.style).toStrictEqual([
    { backgroundColor: "gray" },
    { marginTop: 5 },
  ]);

  tree.unmount();
});

test("unchanged VariableContext skips variable guard checks while updates still apply", () => {
  registerCSS(`.tinted { color: var(--fg); }`);
  const themeA = { "--fg": "red" };
  const themeB = { "--fg": "blue" };

  const tree = render(
    <VariableContextProvider value={themeA}>
      <View testID="v" className="tinted" style={{ opacity: 1 }} />
    </VariableContextProvider>,
  );
  expect(screen.getByTestId("v").props.style).toStrictEqual([
    { color: "red" },
    { opacity: 1 },
  ]);

  const updateRulesSpy = jest.spyOn(rulesModule, "updateRules");
  try {
    tree.rerender(
      <VariableContextProvider value={themeA}>
        <View testID="v" className="tinted" style={{ opacity: 0.5 }} />
      </VariableContextProvider>,
    );
    expect(updateRulesSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId("v").props.style).toStrictEqual([
      { color: "red" },
      { opacity: 0.5 },
    ]);

    tree.rerender(
      <VariableContextProvider value={themeB}>
        <View testID="v" className="tinted" style={{ opacity: 0.5 }} />
      </VariableContextProvider>,
    );
    expect(updateRulesSpy).toHaveBeenCalled();
    expect(screen.getByTestId("v").props.style).toStrictEqual([
      { color: "blue" },
      { opacity: 0.5 },
    ]);
  } finally {
    updateRulesSpy.mockRestore();
    tree.unmount();
  }
});

test("attribute prop update without style-guard invalidation is seen when a media query later matches, without resubscribing when unchanged", () => {
  registerCSS(`
    .attr-mq { height: 5px; }
    @media (min-width: 600px) { .attr-mq[disabled] { width: 20px; } }
  `);
  const origW = vw.get();
  const origH = vh.get();
  vw.set(500);
  vh.set(500);
  const tree = render(
    <View
      testID="item"
      className="attr-mq"
      // @ts-expect-error test attribute prop on View
      disabled={false}
      style={{ opacity: 1 }}
    />,
  );
  const observeSpy = jest.spyOn(reactivityModule, "observeReads");
  const cleanupSpy = jest.spyOn(reactivityModule, "cleanupEffect");
  try {
    // Re-rendering with unchanged disabled and a new plain inline style does not
    // re-run useLayoutEffect (no unsubscribe/resubscribe churn).
    tree.rerender(
      <View
        testID="item"
        className="attr-mq"
        // @ts-expect-error test attribute prop on View
        disabled={false}
        style={{ opacity: 0.75 }}
      />,
    );
    expect(observeSpy).not.toHaveBeenCalled();
    expect(cleanupSpy).not.toHaveBeenCalled();

    // Changing disabled still invalidates via the attribute guard even while @media is false.
    tree.rerender(
      <View
        testID="item"
        className="attr-mq"
        // @ts-expect-error test attribute prop on View
        disabled={true}
        style={{ opacity: 0.5 }}
      />,
    );
    act(() => {
      vw.set(700);
    });
    expect(screen.getByTestId("item").props.style).toStrictEqual([
      { height: 5, width: 20 },
      { opacity: 0.5 },
    ]);
  } finally {
    observeSpy.mockRestore();
    cleanupSpy.mockRestore();
    tree.unmount();
    vw.set(origW);
    vh.set(origH);
  }
});
