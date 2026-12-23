import { memo, useState } from "react";

import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { colorScheme } from "react-native-css";
import { View } from "react-native-css/components";
import { registerCSS } from "react-native-css/jest";

import * as rules from "../../native/react/rules";

const Child = memo(() => <View testID="child" className="child" />);

test("named attribute groups update memoized descendants and isolate siblings", () => {
  registerCSS(`
    .group { container-name: group; }
    .child { width: 40px; }
    .group[data-state="open"] .child { width: 80px; }
  `);
  const subject = (state?: string) => (
    <>
      <View className="group" {...{ dataSet: { state } }}>
        <Child />
      </View>
      <View className="group" {...{ dataSet: { state: "closed" } }}>
        <View testID="sibling" className="child" />
      </View>
    </>
  );
  render(subject("closed"));
  expect(screen.getByTestId("child").props.style.width).toBe(40);
  screen.rerender(subject("open"));
  expect(screen.getByTestId("child").props.style.width).toBe(80);
  expect(screen.getByTestId("sibling").props.style.width).toBe(40);
  screen.rerender(subject());
  expect(screen.getByTestId("child").props.style.width).toBe(40);
});

test("the nearest named ancestor supplies the attribute condition", () => {
  registerCSS(`.group { container-name: group; } .child { width: 40px; }
    .group[aria-selected="true"] .child { width: 80px; }`);
  const subject = (inner: boolean) => (
    <View className="group" aria-selected>
      <View className="group" aria-selected={inner}>
        <Child />
      </View>
    </View>
  );
  render(subject(false));
  expect(screen.getByTestId("child").props.style.width).toBe(40);
  screen.rerender(subject(true));
  expect(screen.getByTestId("child").props.style.width).toBe(80);
  screen.rerender(subject(false));
  expect(screen.getByTestId("child").props.style.width).toBe(40);
});

test("ancestor attribute flags survive is and where selector compilation", () => {
  registerCSS(`.child { width: 40px; height: 20px; }
    .child:is(.group[data-state="OPEN" i] *) { width: 80px; }
    .child:where(.group[data-state="OPEN" i] *) { height: 60px; }`);
  const subject = (state: string) => (
    <View className="will-change-container group" {...{ dataSet: { state } }}>
      <Child />
    </View>
  );
  render(subject("closed"));
  expect(screen.getByTestId("child").props.style).toMatchObject({
    width: 40,
    height: 20,
  });
  screen.rerender(subject("open"));
  expect(screen.getByTestId("child").props.style).toMatchObject({
    width: 80,
    height: 60,
  });
  screen.rerender(subject("closed"));
  expect(screen.getByTestId("child").props.style).toMatchObject({
    width: 40,
    height: 20,
  });
});

describe("a group that changes while the rest of the rule is false", () => {
  const app = (selected: boolean) => (
    <View className="group" aria-selected={selected}>
      <Child />
    </View>
  );
  const width = (): unknown => screen.getByTestId("child").props.style.width;

  afterEach(() => {
    act(() => {
      colorScheme.set("light");
    });
  });

  test("is used when the media query starts to match", () => {
    registerCSS(`.group { container-name: group; } .child { width: 40px; }
      @media (prefers-color-scheme: dark) {
        .group[aria-selected="true"] .child { width: 80px; }
      }`);
    act(() => {
      colorScheme.set("light");
    });
    render(app(false));
    screen.rerender(app(true));
    expect(width()).toBe(40);

    act(() => {
      colorScheme.set("dark");
    });
    expect(width()).toBe(80);
  });

  test("is used when the element's own pseudo-class turns on", () => {
    registerCSS(`.group { container-name: group; } .child { width: 40px; }
      .group[aria-selected="true"] .child:active { width: 80px; }`);
    render(app(false));
    screen.rerender(app(true));
    expect(width()).toBe(40);

    fireEvent(screen.getByTestId("child"), "pressIn");
    expect(width()).toBe(80);
  });

  test("includes a container name gained by an ancestor", () => {
    registerCSS(`.x { container-name: x; } .keep { container-name: keep; }
      .child { width: 40px; }
      @media (prefers-color-scheme: dark) {
        @container x (min-width: 0px) { .child { width: 80px; } }
      }`);
    act(() => {
      colorScheme.set("light");
    });
    const subject = (className: string) => (
      <View className={className}>
        <Child />
      </View>
    );
    render(subject("keep"));
    screen.rerender(subject("keep x"));
    expect(width()).toBe(40);

    act(() => {
      colorScheme.set("dark");
    });
    expect(width()).toBe(80);
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

test.each([
  ["on its own", (rule: string) => rule, 80],
  [
    "behind a false media query",
    (rule: string) => `@media (width > 100000px) { ${rule} }`,
    40,
  ],
])(
  "a group attribute %s only updates children that read it",
  (_, wrap, selectedWidth) => {
    registerCSS(`.group { container-name: group; } .child { width: 40px; }
      ${wrap(`.group[aria-selected="true"][data-size="lg"] .child { width: 80px; }`)}`);
    const app = (props: object) => (
      <View className="group" {...props}>
        <Child />
      </View>
    );
    const updateRules = jest.spyOn(rules, "updateRules");
    const childUpdates = () => {
      const count = updateRules.mock.calls.filter(
        ([, props]) => props?.testID === "child",
      ).length;
      updateRules.mockClear();
      return count;
    };

    render(app({ "aria-selected": true, "dataSet": { size: "sm" } }));
    expect(childUpdates()).toBeGreaterThan(0);

    screen.rerender(
      app({
        "aria-selected": true,
        "aria-label": "new",
        "dataSet": { size: "sm", other: 1 },
      }),
    );
    expect(childUpdates()).toBe(0);

    screen.rerender(app({ "aria-selected": true, "dataSet": { size: "lg" } }));
    expect(childUpdates()).toBeGreaterThan(0);
    expect(screen.getByTestId("child").props.style).toStrictEqual({
      width: selectedWidth,
    });
  },
);

test("a group without attribute queries doesn't update children when its props change", () => {
  registerCSS(`.group { container-name: group; }
    .child { width: 40px; } .group:active .child { width: 80px; }`);
  const app = (label: string) => (
    <View className="group" aria-label={label}>
      <Child />
    </View>
  );
  render(app("a"));
  const updateRules = jest.spyOn(rules, "updateRules");
  screen.rerender(app("b"));
  expect(
    updateRules.mock.calls.filter(([, props]) => props?.testID === "child"),
  ).toHaveLength(0);
});

test("a group attribute mutated in place is seen on the next render", () => {
  registerCSS(`.group { container-name: group; } .child { width: 40px; }
    .group[data-size="lg"] .child { width: 80px; }`);
  const dataSet = { size: "sm" };
  const app = () => (
    <View className="group" {...{ dataSet }}>
      <Child />
    </View>
  );
  render(app());
  dataSet.size = "lg";
  screen.rerender(app());
  expect(screen.getByTestId("child").props.style).toStrictEqual({ width: 80 });
});

test("a group with the same attribute value takes over from one that lost its name", () => {
  registerCSS(`.group { container-name: group; } .child { width: 40px; }
    .group:active[aria-selected="true"] .child { width: 80px; }`);
  const app = (inner: string) => (
    <View testID="outer" className="group" aria-selected>
      <View className={`will-change-container ${inner}`} aria-selected>
        <Child />
      </View>
    </View>
  );
  render(app("group"));
  screen.rerender(app(""));
  fireEvent(screen.getByTestId("outer"), "pressIn");
  expect(screen.getByTestId("child").props.style).toStrictEqual({ width: 80 });
});

describe("new CSS that adds an attribute condition without matching it yet", () => {
  const css = `.group { container-name: group; } .base { width: 40px; }`;
  const Extra = memo((props: object) => (
    <View testID="child" className="base extra" {...props} />
  ));
  const app = (group: object, own?: object) => (
    <View className="group" {...group}>
      <Extra {...own} />
    </View>
  );
  const width = (): unknown => screen.getByTestId("child").props.style.width;
  const inject = (rules: string) => {
    act(() => {
      registerCSS(rules);
    });
  };

  test("follows a group attribute that changes afterwards", () => {
    registerCSS(`${css} .group:active .extra { height: 10px; }`);
    render(app({ "aria-selected": false }));
    inject(`.group[aria-selected="true"] .extra { width: 80px; }`);
    expect(width()).toBe(40);
    screen.rerender(app({ "aria-selected": true }));
    expect(width()).toBe(80);
  });

  test("uses a group attribute that changed before", () => {
    const active = `.group:active .extra { height: 10px; }`;
    registerCSS(`${css} ${active}`);
    render(app({ "aria-selected": false }));
    screen.rerender(app({ "aria-selected": true }));
    inject(`${active} .group[aria-selected="true"] .extra { width: 80px; }`);
    expect(width()).toBe(80);
  });

  test("follows the element's own attribute", () => {
    registerCSS(`${css} .extra:active { height: 10px; }`);
    render(app({}, { "aria-busy": false }));
    inject(`.extra[aria-busy="true"] { width: 80px; }`);
    expect(width()).toBe(40);
    screen.rerender(app({}, { "aria-busy": true }));
    expect(width()).toBe(80);
  });
});

test("a nearer group that changes is used when a farther group turns on", () => {
  registerCSS(`.outer { container-name: outer; } .inner { container-name: inner; }
    .child { width: 40px; }
    .child:is(.outer:active *):is(.inner[aria-selected="true"] *) { width: 80px; }`);
  let select!: (selected: boolean) => void;
  // Holds its own state, so the outer group doesn't render again
  function Inner() {
    const [selected, setSelected] = useState(false);
    select = setSelected;
    return (
      <View className="inner" aria-selected={selected}>
        <Child />
      </View>
    );
  }
  render(
    <View testID="outer" className="outer">
      <Inner />
    </View>,
  );
  act(() => {
    select(true);
  });
  expect(screen.getByTestId("child").props.style.width).toBe(40);

  fireEvent(screen.getByTestId("outer"), "pressIn");
  expect(screen.getByTestId("child").props.style.width).toBe(80);
});
