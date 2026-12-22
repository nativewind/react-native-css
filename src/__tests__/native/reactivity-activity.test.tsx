import { Activity, useLayoutEffect } from "react";

import { act, render } from "@testing-library/react-native";
import { styled } from "react-native-css";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";
import { colorScheme, vars } from "react-native-css/runtime";

import * as rulesModule from "../../native/react/rules";
import { stylesFamily } from "../../native/styles";

/**
 * <Activity mode="hidden"> renders children without mounting effects, so
 * conditions may change between useNativeCss's state initializer and its
 * first effect setup.
 */

function Fixture({ className }: { className: string }) {
  return <View testID={testID} className={className} />;
}

function ActivityFixture({
  hidden,
  className,
}: {
  hidden: boolean;
  className: string;
}) {
  return (
    <Activity mode={hidden ? "hidden" : "visible"}>
      <Fixture className={className} />
    </Activity>
  );
}

test("pre-rendered hidden Activity shows current styles on first show and stays reactive", () => {
  registerCSS(`
.audit-activity-prerender { color: blue; }

@media (prefers-color-scheme: dark) {
  .audit-activity-prerender { color: red; }
}
`);

  const screen = render(
    <ActivityFixture hidden className="audit-activity-prerender" />,
  );

  // Effects mount for the first time
  screen.rerender(
    <ActivityFixture hidden={false} className="audit-activity-prerender" />,
  );
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "#00f",
  });

  // Subscriptions are live
  act(() => {
    colorScheme.set("dark");
  });
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "#f00",
  });

  screen.unmount();
});

test("applies condition changes made while pre-rendered hidden, before first show", () => {
  registerCSS(`
.audit-activity-stale { color: blue; }

@media (prefers-color-scheme: dark) {
  .audit-activity-stale { color: red; }
}
`);

  const screen = render(
    <ActivityFixture hidden className="audit-activity-stale" />,
  );

  // Change conditions after the initializer, before effects mount
  act(() => {
    colorScheme.set("dark");
  });

  screen.rerender(
    <ActivityFixture hidden={false} className="audit-activity-stale" />,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "#f00",
  });

  screen.unmount();
});

test("unrelated condition changes during the pre-render window do not force a catch-up render", () => {
  registerCSS(`
.audit-activity-unrelated { color: blue; }
`);

  // colorScheme is not a dependency, so changing it should not force a re-render
  let renders = 0;
  function CountingFixture({ className }: { className: string }) {
    renders++;
    return <View testID={testID} className={className} />;
  }

  const screen = render(
    <Activity mode="hidden">
      <CountingFixture className="audit-activity-unrelated" />
    </Activity>,
  );

  expect(renders).toBe(1);

  act(() => {
    colorScheme.set("dark");
  });

  screen.rerender(
    <Activity mode="visible">
      <CountingFixture className="audit-activity-unrelated" />
    </Activity>,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "#00f",
  });

  // No extra catch-up render
  expect(renders).toBe(2);

  screen.unmount();
});

test("applies condition changes made while hidden, after a visible mount (mid-life replay)", () => {
  registerCSS(`
.audit-activity-midlife { color: blue; }

@media (prefers-color-scheme: dark) {
  .audit-activity-midlife { color: red; }
}
`);

  const screen = render(
    <ActivityFixture hidden={false} className="audit-activity-midlife" />,
  );
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "#00f",
  });

  // Hiding keeps state but cleans up effects
  screen.rerender(
    <ActivityFixture hidden className="audit-activity-midlife" />,
  );

  act(() => {
    colorScheme.set("dark");
  });

  screen.rerender(
    <ActivityFixture hidden={false} className="audit-activity-midlife" />,
  );
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "#f00",
  });

  screen.unmount();
});

test.each(["hidden", "visible"] as const)(
  "a tree first shown %s derives its styles once while hidden, however often it renders",
  (firstMode) => {
    registerCSS(`
.audit-activity-before { background-color: blue; }
.audit-activity-after { background-color: red; }
.audit-activity-child { color: var(--audit-color); }
`);
    const style = [vars({ "--audit-color": "green" })];
    const tree = (
      mode: "hidden" | "visible",
      className: string,
      count: number,
    ) => (
      <Activity mode={mode}>
        <View className={className} style={style} nativeID={String(count)}>
          <View
            testID={testID}
            className="audit-activity-child"
            nativeID={String(count)}
          />
        </View>
      </Activity>
    );

    const screen = render(tree(firstMode, "audit-activity-before", 0));
    screen.rerender(tree("hidden", "audit-activity-after", 0));
    const entries = stylesFamily.size();
    const updateRules = jest.spyOn(rulesModule, "updateRules");
    try {
      for (let count = 1; count <= 5; count++) {
        screen.rerender(tree("hidden", "audit-activity-after", count));
      }
      expect(updateRules).not.toHaveBeenCalled();
      expect(stylesFamily.size()).toBe(entries);
    } finally {
      updateRules.mockRestore();
    }

    screen.rerender(tree("visible", "audit-activity-after", 6));
    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      color: "green",
    });
    screen.unmount();
  },
);

test("a class changed away and back while hidden commits only the current styles when shown", () => {
  registerCSS(`
.audit-activity-scheme { opacity: 0.3; }
@media (prefers-color-scheme: dark) { .audit-activity-scheme { opacity: 0.9; } }
.audit-activity-other { opacity: 0.1; }
`);
  act(() => {
    colorScheme.set("light");
  });
  const committed: unknown[] = [];
  const Recorder = styled(
    ({ style }: { style?: unknown }) => {
      useLayoutEffect(() => {
        committed.push(style);
      });
      return null;
    },
    { className: "style" },
  );
  const tree = (mode: "hidden" | "visible", className: string) => (
    <Activity mode={mode}>
      <Recorder className={className} />
    </Activity>
  );
  const screen = render(tree("visible", "audit-activity-scheme"));
  try {
    screen.rerender(tree("hidden", "audit-activity-other"));
    act(() => {
      colorScheme.set("dark");
    });
    screen.rerender(tree("visible", "audit-activity-scheme"));
    expect(committed).toStrictEqual([{ opacity: 0.3 }, { opacity: 0.9 }]);
  } finally {
    screen.unmount();
    act(() => {
      colorScheme.set("light");
    });
  }
});
