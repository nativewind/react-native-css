import { act, render, screen } from "@testing-library/react-native";
import { colorScheme, VariableContextProvider, vars } from "react-native-css";
import { Text } from "react-native-css/components/Text";
import { View } from "react-native-css/components/View";
import { registerCSS } from "react-native-css/jest";

import { MAX_PLAN_CACHE, updateRules } from "../../native/react/rules";
import * as useNativeCssModule from "../../native/react/useNativeCss";
import {
  EMPTY_READS,
  VAR_SYMBOL,
  vh,
  vw,
  type Effect,
} from "../../native/reactivity";
import { stylesFamily } from "../../native/styles";

test("shared static and rule.v classNames share one stylesFamily entry and release on unmount", () => {
  registerCSS(`
    .p-4 { padding: 16px; }
    .bg-primary { background-color: var(--color-primary); }
    .text-fg { color: var(--color-fg); }
    .text-2xl { font-size: 24px; }
  `);
  stylesFamily.clear();

  const theme = { "--color-primary": "#00a8ff", "--color-fg": "#111111" };
  const tree = render(
    <VariableContextProvider value={theme}>
      {Array.from({ length: 10 }, (_, i) => (
        <View key={i} testID={`v-${i}`} className="p-4 bg-primary">
          <Text testID={`t-${i}`} className="text-fg text-2xl">
            {i}
          </Text>
        </View>
      ))}
    </VariableContextProvider>,
  );

  // 1 shared entry for the Views + 1 shared entry for the Texts
  expect(stylesFamily.size()).toBe(2);
  expect(screen.getByTestId("v-0").props.style).toStrictEqual({
    padding: 16,
    backgroundColor: "#00a8ff",
  });
  expect(screen.getByTestId("v-9").props.style).toStrictEqual({
    padding: 16,
    backgroundColor: "#00a8ff",
  });
  expect(screen.getByTestId("t-0").props.style).toStrictEqual({
    color: "#111111",
    fontSize: 24,
  });
  expect(screen.getByTestId("t-9").props.style).toStrictEqual({
    color: "#111111",
    fontSize: 24,
  });

  // Theme switch updates both static-plan Views and rule.v Texts
  const dark = { "--color-primary": "#273c75", "--color-fg": "#ffffff" };
  tree.rerender(
    <VariableContextProvider value={dark}>
      {Array.from({ length: 10 }, (_, i) => (
        <View key={i} testID={`v-${i}`} className="p-4 bg-primary">
          <Text testID={`t-${i}`} className="text-fg text-2xl">
            {i}
          </Text>
        </View>
      ))}
    </VariableContextProvider>,
  );
  expect(screen.getByTestId("v-5").props.style).toStrictEqual({
    padding: 16,
    backgroundColor: "#273c75",
  });
  expect(screen.getByTestId("t-5").props.style).toStrictEqual({
    color: "#ffffff",
    fontSize: 24,
  });
  expect(stylesFamily.size()).toBe(2);

  tree.unmount();
  expect(stylesFamily.size()).toBe(0);
});

test("cached plan invalidates on Fast Refresh / registerCSS updates", () => {
  registerCSS(`.card { padding: 8px; } .rounded { border-radius: 4px; }`);

  const tree = render(
    <>
      <View testID="a" className="card rounded" />
      <View testID="b" className="card rounded" />
      <View testID="c" className="card rounded" />
    </>,
  );
  expect(screen.getByTestId("c").props.style).toStrictEqual({
    padding: 8,
    borderRadius: 4,
  });

  act(() => {
    registerCSS(`.card { padding: 20px; } .rounded { border-radius: 4px; }`);
  });

  expect(screen.getByTestId("a").props.style).toStrictEqual({
    padding: 20,
    borderRadius: 4,
  });
  expect(screen.getByTestId("c").props.style).toStrictEqual({
    padding: 20,
    borderRadius: 4,
  });
  tree.unmount();
});

test("media-query plan skips re-renders when viewport moves without flipping conditions, and updates when it flips", () => {
  registerCSS(`
    .base { height: 10px; }
    @media (min-width: 600px) { .wide { width: 100px; } }
  `);
  const origW = vw.get();
  const origH = vh.get();
  vw.set(500);
  vh.set(500);

  const tree = render(
    <>
      <View testID="m0" className="base wide" />
      <View testID="m1" className="base wide" />
      <View testID="m2" className="base wide" />
    </>,
  );
  expect(screen.getByTestId("m2").props.style).toStrictEqual({ height: 10 });

  const renders = jest.spyOn(useNativeCssModule, "useNativeCss");
  try {
    // Still < 600px: notifier evaluates media query to false again -> 0 re-renders
    act(() => {
      vw.set(550);
    });
    expect(renders).not.toHaveBeenCalled();

    // Crosses 600px: notifier invalidates plan and updates every sibling
    act(() => {
      vw.set(700);
    });
    expect(screen.getByTestId("m0").props.style).toStrictEqual({
      height: 10,
      width: 100,
    });
    expect(screen.getByTestId("m2").props.style).toStrictEqual({
      height: 10,
      width: 100,
    });
  } finally {
    renders.mockRestore();
    tree.unmount();
    vw.set(origW);
    vh.set(origH);
  }
});

test("dark: media-query plan with rule.v keeps VariableContext consistent and updates on colorScheme toggle", () => {
  registerCSS(`
    .label { color: #000000; }
    @media (prefers-color-scheme: dark) { .dark-label { color: #ffffff; } }
  `);
  act(() => {
    colorScheme.set("light");
  });

  const tree = render(
    <>
      <Text testID="d0" className="label dark-label">
        a
      </Text>
      <Text testID="d1" className="label dark-label">
        b
      </Text>
      <Text testID="d2" className="label dark-label">
        c
      </Text>
    </>,
  );
  expect(screen.getByTestId("d2").props.style).toStrictEqual({
    color: "#000",
  });

  act(() => {
    colorScheme.set("dark");
  });
  expect(screen.getByTestId("d0").props.style).toStrictEqual({
    color: "#fff",
  });
  expect(screen.getByTestId("d2").props.style).toStrictEqual({
    color: "#fff",
  });

  act(() => {
    colorScheme.set("light");
  });
  expect(screen.getByTestId("d2").props.style).toStrictEqual({
    color: "#000",
  });

  tree.unmount();
});

test("inline vars() bypasses static plan without affecting sibling components sharing the className", () => {
  registerCSS(`.box { background-color: var(--bg, gray); }`);

  const tree = render(
    <>
      <View testID="s0" className="box" />
      <View testID="s1" className="box" />
      {/* eslint-disable-next-line @typescript-eslint/no-deprecated */}
      <View testID="override" className="box" style={vars({ "--bg": "red" })} />
      <View testID="s2" className="box" />
    </>,
  );

  expect(screen.getByTestId("s0").props.style).toStrictEqual({
    backgroundColor: "gray",
  });
  expect(screen.getByTestId("override").props.style).toStrictEqual({
    backgroundColor: "red",
  });
  expect(screen.getByTestId("s2").props.style).toStrictEqual({
    backgroundColor: "gray",
  });

  tree.unmount();
});

test("evicting plans past MAX_PLAN_CACHE keeps mounted views reactive and releases entries on unmount", () => {
  registerCSS(`
    .pinned { padding: 8px; }
    @media (prefers-color-scheme: dark) {
      .pinned-dark { background-color: #111111; }
    }
    .filler { margin: 2px; }
  `);
  stylesFamily.clear();

  act(() => {
    colorScheme.set("light");
  });

  // Mount two views so "pinned pinned-dark" promotes into staticPlanCache (oldest entry)
  const tree = render(
    <>
      <View testID="pinned-0" className="pinned pinned-dark" />
      <View testID="pinned-1" className="pinned pinned-dark" />
    </>,
  );

  expect(screen.getByTestId("pinned-1").props.style).toStrictEqual({
    padding: 8,
  });

  // Promote MAX_PLAN_CACHE + 10 distinct className strings so "pinned pinned-dark"
  // is evicted from staticPlanCache, seenClassNames, and tokenCache
  const dummyEffect: Effect = { observers: new Set(), run: jest.fn() };
  const dummyBaseState: useNativeCssModule.ComponentState = {
    configs: [{ source: "className", target: ["style"] }],
    ruleEffect: dummyEffect,
    ruleEffectGetter: (obs) => obs.get(dummyEffect),
    ruleReads: EMPTY_READS,
    styleEffect: dummyEffect,
    inheritedVariables: { [VAR_SYMBOL]: true },
    inheritedContainers: {},
  };

  for (let i = 0; i < MAX_PLAN_CACHE + 10; i++) {
    const props = { className: `filler u-${i}` };
    // First hit records in seenClassNames; second hit promotes into staticPlanCache
    updateRules(
      dummyBaseState,
      props,
      dummyBaseState.inheritedVariables,
      dummyBaseState.inheritedContainers,
      false,
      false,
    );
    updateRules(
      dummyBaseState,
      props,
      dummyBaseState.inheritedVariables,
      dummyBaseState.inheritedContainers,
      false,
      false,
    );
  }

  // Mounted views whose cached plan was evicted must still react to colorScheme changes
  act(() => {
    colorScheme.set("dark");
  });
  expect(screen.getByTestId("pinned-0").props.style).toStrictEqual({
    padding: 8,
    backgroundColor: "#111",
  });
  expect(screen.getByTestId("pinned-1").props.style).toStrictEqual({
    padding: 8,
    backgroundColor: "#111",
  });

  // Re-mounting a view with the evicted className renders the current styles cleanly
  tree.rerender(
    <>
      <View testID="pinned-0" className="pinned pinned-dark" />
      <View testID="pinned-1" className="pinned pinned-dark" />
      <View testID="pinned-2" className="pinned pinned-dark" />
    </>,
  );
  expect(screen.getByTestId("pinned-2").props.style).toStrictEqual({
    padding: 8,
    backgroundColor: "#111",
  });

  // Fast Refresh / registerCSS still updates mounted views after eviction
  act(() => {
    registerCSS(`
      .pinned { padding: 24px; }
      @media (prefers-color-scheme: dark) {
        .pinned-dark { background-color: #111111; }
      }
    `);
  });
  expect(screen.getByTestId("pinned-1").props.style).toStrictEqual({
    padding: 24,
    backgroundColor: "#111",
  });

  // Unmounting releases the mounted views' stylesFamily entry
  const sizeBeforeUnmount = stylesFamily.size();
  tree.unmount();
  expect(stylesFamily.size()).toBe(sizeBeforeUnmount - 1);

  act(() => {
    colorScheme.set("light");
  });
});
