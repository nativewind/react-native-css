import type { ComponentType } from "react";
import { StyleSheet } from "react-native";

import { act, render, screen } from "@testing-library/react-native";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";

// Check the engine output at the Reanimated boundary. Native interpolation is
// covered by the Release renderer suite, not by a fake getAnimatedStyle helper.
jest.mock("../../native/reanimated", () => ({
  animatedComponentFamily: (component: unknown) => component,
}));
const style = () =>
  StyleSheet.flatten(screen.getByTestId(testID).props.style) as
    | Record<string, unknown>
    | undefined;
const horizontal = { from: { marginLeft: "100%" }, to: { marginLeft: "0%" } };
const vertical = { from: { marginTop: "0%" }, to: { marginTop: "50%" } };
const keyframes = `@keyframes slide-in { from { margin-left: 100%; } to { margin-left: 0%; } }
  @keyframes slide-down { from { margin-top: 0%; } to { margin-top: 50%; } }`;

test("basic animation delivers keyframes and duration to Reanimated", () => {
  registerCSS(
    `${keyframes} .motion { animation-name: slide-in; animation-duration: 1s; }`,
  );
  render(<View testID={testID} className="motion" />);
  expect(style()).toMatchObject({
    animationName: [horizontal],
    animationDuration: [1000],
  });
});

test("a pseudo-element's variable does not reach the element's animation shorthand", () => {
  registerCSS(
    `${keyframes} .motion { --d: 1s; animation: slide-in var(--d); } .motion::placeholder { --d: 9s; }`,
  );
  render(<View testID={testID} className="motion" />);
  expect(style()).toMatchObject({ animationDuration: 1000 });
});

test("updating animation replaces keyframes, then removes and restores them", () => {
  registerCSS(
    `${keyframes} .horizontal { animation: slide-in 1s linear; } .vertical { animation: slide-down 2s linear; }`,
  );
  render(<View testID={testID} className="horizontal" />);
  expect(style()).toMatchObject({
    animationName: [horizontal],
    animationDuration: [1000],
  });
  screen.rerender(<View testID={testID} className="vertical" />);
  expect(style()).toMatchObject({
    animationName: [vertical],
    animationDuration: [2000],
  });
  screen.rerender(<View testID={testID} />);
  expect(style()?.animationName).toBeUndefined();
  expect(style()?.animationDuration).toBeUndefined();
  screen.rerender(<View testID={testID} className="horizontal" />);
  expect(style()).toMatchObject({
    animationName: [horizontal],
    animationDuration: [1000],
  });
});

test("parsable shorthand animation preserves duration, timing, and fill", () => {
  registerCSS(
    `${keyframes} .motion { animation: slide-in 1s linear 250ms 2 alternate both; }`,
  );
  render(<View testID={testID} className="motion" />);
  expect(style()).toMatchObject({
    animationName: [horizontal],
    animationDuration: [1000],
    animationDelay: [250],
    animationIterationCount: [2],
    animationDirection: ["alternate"],
    animationFillMode: ["both"],
    animationTimingFunction: "linear",
  });
});

test.each([
  [undefined, "var(--animation-name) 1s linear"],
  [false, "var(--animation-name) 1s linear"],
  [undefined, "1s linear var(--animation-name)"],
  [false, "1s linear var(--animation-name)"],
] as const)(
  "variable shorthand animation updates with inlineVariables=%s and %s",
  (inlineVariables, shorthand) => {
    registerCSS(
      `${keyframes} .motion { animation: ${shorthand}; }
    .horizontal { --animation-name: slide-in; } .vertical { --animation-name: slide-down; }`,
      { inlineVariables },
    );
    render(<View testID={testID} className="motion horizontal" />);
    expect(style()).toMatchObject({
      animationName: horizontal,
      animationDuration: 1000,
    });
    screen.rerender(<View testID={testID} className="motion vertical" />);
    expect(style()).toMatchObject({
      animationName: vertical,
      animationDuration: 1000,
    });
  },
);

test("an unresolved animation name is omitted and a later variable restores it", () => {
  registerCSS(
    `${keyframes} .motion { animation-name: var(--animation-name); animation-duration: 1s; }
    .horizontal { --animation-name: slide-in; }`,
    { inlineVariables: false },
  );
  render(<View testID={testID} className="motion" />);
  expect(style()?.animationName).toBeUndefined();
  screen.rerender(<View testID={testID} className="motion horizontal" />);
  expect(style()).toMatchObject({ animationName: horizontal });
  screen.rerender(<View testID={testID} className="motion" />);
  expect(style()?.animationName).toBeUndefined();
});

test("animation name variables retain a keyframe fallback and none", () => {
  registerCSS(
    `${keyframes} .motion { animation-name: var(--animation-name, slide-in); }
    .stopped { --animation-name: none; }`,
    { inlineVariables: false },
  );
  render(<View testID={testID} className="motion" />);
  expect(style()).toMatchObject({ animationName: horizontal });
  screen.rerender(<View testID={testID} className="motion stopped" />);
  expect(style()?.animationName).toBe("none");
  screen.rerender(<View testID={testID} className="motion" />);
  expect(style()).toMatchObject({ animationName: horizontal });
});

test("an invalid numeric animation name is omitted without throwing", () => {
  registerCSS(
    `.motion { animation-name: var(--animation-name); --animation-name: 12px; }`,
    { inlineVariables: false },
  );
  render(<View testID={testID} className="motion" />);
  expect(style()?.animationName).toBeUndefined();
});

// Chromium 153, Firefox 155 and WebKit 26.6 apply a later longhand over the variable-held shorthand before it
test.each([undefined, false] as const)(
  "a written animation-duration after a variable animation applies with inlineVariables=%s",
  (inlineVariables) => {
    registerCSS(
      `${keyframes} .other { --motion: none; } .earlier { --motion: slide-in 1s; animation: var(--motion); } .later { animation-duration: 2s; }`,
      { inlineVariables },
    );
    render(<View testID={testID} className="earlier later" />);
    expect(style()).toMatchObject({
      animationName: horizontal,
      animationDuration: [2000],
    });
  },
);

test("multiple animation names preserve keyframe order and timing metadata", () => {
  registerCSS(`${keyframes} .motion {
    animation: slide-in 1s linear 250ms 2 alternate both,
      slide-down 2s ease-in 500ms infinite reverse forwards;
  }`);
  render(<View testID={testID} className="motion" />);
  expect(style()).toMatchObject({
    animationName: [horizontal, vertical],
    animationDuration: [1000, 2000],
    animationDelay: [250, 500],
    animationIterationCount: [2, "infinite"],
    animationDirection: ["alternate", "reverse"],
    animationFillMode: ["both", "forwards"],
    animationTimingFunction: ["linear", "ease-in"],
  });
});

test("multiple keyframe selectors retain their distinct percentage positions", () => {
  registerCSS(`@keyframes pause { 0%, 50% { opacity: 0; } 100% { opacity: 1; } }
    .motion { animation: pause 2s linear; }`);
  render(<View testID={testID} className="motion" />);
  expect(style()).toMatchObject({
    animationName: [{ "0%, 50%": { opacity: 0 }, "1": { opacity: 1 } }],
  });
});

test("advanced timing resolves through the installed Reanimated CSS API", () => {
  registerCSS(`${keyframes} .motion {
    animation: slide-in 1s cubic-bezier(0.2, 0.4, 0.6, 0.8);
    transition: opacity 2s steps(4, jump-end);
  }`);
  render(<View testID={testID} className="motion" />);
  // Check the actual installed CSS timing constructors. LightningCSS uses
  // float32 coordinates and canonicalizes jump-end to its end alias.
  const { cubicBezier, steps } = jest.requireActual<
    typeof import("react-native-reanimated")
  >("react-native-reanimated");
  expect(style()?.animationTimingFunction).toEqual(
    cubicBezier(
      Math.fround(0.2),
      Math.fround(0.4),
      Math.fround(0.6),
      Math.fround(0.8),
    ),
  );
  expect(style()?.transitionTimingFunction).toEqual(steps(4, "end"));
});

test("the Reanimated wrapper is cached by original component identity", () => {
  const { animatedComponentFamily } = jest.requireActual<
    typeof import("../../native/reanimated")
  >("../../native/reanimated");
  const native =
    jest.requireActual<typeof import("react-native")>("react-native");
  const wrapped = animatedComponentFamily(native.View);
  expect(wrapped).not.toBe(native.View);
  expect(animatedComponentFamily(native.View)).toBe(wrapped);
  expect(animatedComponentFamily(native.Text)).not.toBe(wrapped);
});

test.each(["View", "Text", "Image", "ScrollView", "FlatList"] as const)(
  "an existing Reanimated %s keeps its identity",
  (name) => {
    const { animatedComponentFamily } = jest.requireActual<
      typeof import("../../native/reanimated")
    >("../../native/reanimated");
    const Animated = jest.requireActual<
      typeof import("react-native-reanimated")
    >("react-native-reanimated").default;
    const component = Animated[name] as unknown as ComponentType;
    expect(animatedComponentFamily(component)).toBe(component);
  },
);

test("a regular component with the same display name still receives a wrapper", () => {
  const { animatedComponentFamily } = jest.requireActual<
    typeof import("../../native/reanimated")
  >("../../native/reanimated");
  const Animated = jest.requireActual<typeof import("react-native-reanimated")>(
    "react-native-reanimated",
  ).default;
  const Regular = () => null;
  Regular.displayName = (Animated.View as { displayName?: string }).displayName;
  expect(animatedComponentFamily(Regular)).not.toBe(Regular);
});

const unwrap = (value: unknown): unknown =>
  Array.isArray(value) ? value[0] : value;

describe("animation shorthand via CSS variables (#525, #530)", () => {
  const spinKeyframes = `@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`;
  const spin = {
    from: { transform: [{ rotate: "0deg" }] },
    to: { transform: [{ rotate: "360deg" }] },
  };

  test.each([undefined, false] as const)(
    "full shorthand with direction, fill, delay, and iteration works via var() with inlineVariables=%s",
    (inlineVariables) => {
      registerCSS(
        `${keyframes}
        .other { --a: none; }
        .motion { --a: slide-in 1s linear 250ms 2 alternate both; animation: var(--a); }`,
        { inlineVariables },
      );
      render(<View testID={testID} className="motion" />);
      const result = style();
      expect(unwrap(result?.animationName)).toEqual(horizontal);
      expect(unwrap(result?.animationDuration)).toBe(1000);
      expect(unwrap(result?.animationDelay)).toBe(250);
      expect(unwrap(result?.animationIterationCount)).toBe(2);
      expect(unwrap(result?.animationDirection)).toBe("alternate");
      expect(unwrap(result?.animationFillMode)).toBe("both");
      expect(unwrap(result?.animationPlayState)).toBe("running");
      expect(result?.animationTimingFunction).toBe("linear");
    },
  );

  test.each([undefined, false] as const)(
    "play-state and arbitrary token orders work via var() with inlineVariables=%s",
    (inlineVariables) => {
      registerCSS(
        `${keyframes}
        .other { --a: none; }
        .motion { --a: 2 alternate-reverse both 1s 250ms ease-out paused slide-in; animation: var(--a); }`,
        { inlineVariables },
      );
      render(<View testID={testID} className="motion" />);
      const result = style();
      expect(unwrap(result?.animationName)).toEqual(horizontal);
      expect(unwrap(result?.animationDuration)).toBe(1000);
      expect(unwrap(result?.animationDelay)).toBe(250);
      expect(unwrap(result?.animationIterationCount)).toBe(2);
      expect(unwrap(result?.animationDirection)).toBe("alternate-reverse");
      expect(unwrap(result?.animationFillMode)).toBe("both");
      expect(unwrap(result?.animationPlayState)).toBe("paused");
      expect(result?.animationTimingFunction).toBe("ease-out");
    },
  );

  test.each([
    [
      "duration and iteration without delay",
      "slide-in 1s 2",
      {
        animationName: horizontal,
        animationDuration: 1000,
        animationDelay: 0,
        animationIterationCount: 2,
      },
    ],
    [
      "iteration before duration",
      "slide-in 2 1s",
      {
        animationName: horizontal,
        animationDuration: 1000,
        animationDelay: 0,
        animationIterationCount: 2,
      },
    ],
    [
      "duration and delay without iteration",
      "slide-in 1s 250ms",
      {
        animationName: horizontal,
        animationDuration: 1000,
        animationDelay: 250,
        animationIterationCount: 1,
      },
    ],
    [
      "duration, iteration, then delay",
      "slide-in 1s 2 250ms",
      {
        animationName: horizontal,
        animationDuration: 1000,
        animationDelay: 250,
        animationIterationCount: 2,
      },
    ],
    [
      "negative delay",
      "slide-in 1s -250ms",
      {
        animationName: horizontal,
        animationDuration: 1000,
        animationDelay: -250,
        animationIterationCount: 1,
      },
    ],
    [
      "iteration count only",
      "slide-in 2",
      {
        animationName: horizontal,
        animationDuration: 0,
        animationDelay: 0,
        animationIterationCount: 2,
      },
    ],
    [
      "duration only (omitted name defaults to none)",
      "1s",
      {
        animationName: "none",
        animationDuration: 1000,
        animationDelay: 0,
        animationIterationCount: 1,
      },
    ],
  ] as const)("disambiguates %s (%s)", (_label, shorthand, expected) => {
    registerCSS(
      `${keyframes} .motion { --a: ${shorthand}; animation: var(--a); }`,
      { inlineVariables: false },
    );
    render(<View testID={testID} className="motion" />);
    expect(style()).toMatchObject(expected);
  });

  test.each([undefined, false] as const)(
    "step-end, step-start, and case-insensitive keywords work via var() with inlineVariables=%s",
    (inlineVariables) => {
      const { steps } = jest.requireActual<
        typeof import("react-native-reanimated")
      >("react-native-reanimated");

      const cases = [
        ["spin 1s step-end", steps(1, "end")],
        ["spin 1s step-start", steps(1, "start")],
        ["spin 1s STEP-END", steps(1, "end")],
        ["spin 1s STEP-START", steps(1, "start")],
        ["spin 1s EASE-IN", "ease-in"],
        ["spin 1s Ease-Out", "ease-out"],
        ["spin 1s EASE-IN-OUT", "ease-in-out"],
        ["spin 1s LINEAR", "linear"],
        ["spin 1s EASE", "ease"],
      ] as const;

      for (const [shorthand, expectedTiming] of cases) {
        registerCSS(
          `${spinKeyframes} .motion { --a: ${shorthand}; animation: var(--a); }`,
          { inlineVariables },
        );
        render(<View testID={testID} className="motion" />);
        const result = style();
        expect(unwrap(result?.animationName)).toEqual(spin);
        expect(unwrap(result?.animationDuration)).toBe(1000);
        expect(result?.animationTimingFunction).toEqual(expectedTiming);
        screen.unmount();
      }
    },
  );

  test("uppercase keywords for all animation sub-properties normalize to lowercase while preserving keyframe name case", () => {
    registerCSS(
      `@keyframes SpinUp { from { opacity: 0; } to { opacity: 1; } }
      .motion { --a: SpinUp 1S 250MS EASE-IN INFINITE ALTERNATE-REVERSE FORWARDS PAUSED; animation: var(--a); }`,
      { inlineVariables: false },
    );
    render(<View testID={testID} className="motion" />);
    expect(style()).toMatchObject({
      animationName: { from: { opacity: 0 }, to: { opacity: 1 } },
      animationDuration: 1000,
      animationDelay: 250,
      animationTimingFunction: "ease-in",
      animationIterationCount: "infinite",
      animationDirection: "alternate-reverse",
      animationFillMode: "forwards",
      animationPlayState: "paused",
    });
  });

  test.each([undefined, false] as const)(
    "cubic-bezier() and steps() work inside animation: var(--a) with inlineVariables=%s",
    (inlineVariables) => {
      const { cubicBezier, steps } = jest.requireActual<
        typeof import("react-native-reanimated")
      >("react-native-reanimated");

      registerCSS(
        `${spinKeyframes}
        .cb { --a: spin 1s cubic-bezier(0.25, 0.5, 0.75, 1); animation: var(--a); }
        .st { --d: spin 1s steps(4, end); animation: var(--d); }`,
        { inlineVariables },
      );

      render(<View testID={testID} className="cb" />);
      expect(unwrap(style()?.animationName)).toEqual(spin);
      expect(style()?.animationTimingFunction).toEqual(
        cubicBezier(0.25, 0.5, 0.75, 1),
      );

      screen.rerender(<View testID={testID} className="st" />);
      expect(unwrap(style()?.animationName)).toEqual(spin);
      expect(style()?.animationTimingFunction).toEqual(steps(4, "end"));
    },
  );

  test("step-end and step-start outputs are valid Reanimated timing functions", () => {
    const { normalizeSingleCSSAnimationSettings } = jest.requireActual<{
      normalizeSingleCSSAnimationSettings: (
        settings: Record<string, unknown>,
      ) => Record<string, unknown>;
    }>(
      "react-native-reanimated/src/css/native/normalization/animation/settings",
    );

    registerCSS(
      `${spinKeyframes}
      .end { --a: spin 1s step-end; animation: var(--a); }
      .start { --b: spin 1s step-start; animation: var(--b); }`,
      { inlineVariables: false },
    );

    render(<View testID={testID} className="end" />);
    expect(() =>
      normalizeSingleCSSAnimationSettings(style() ?? {}),
    ).not.toThrow();

    screen.rerender(<View testID={testID} className="start" />);
    expect(() =>
      normalizeSingleCSSAnimationSettings(style() ?? {}),
    ).not.toThrow();
  });

  test("keyword precedence and none handling follow CSS Animations 1", () => {
    registerCSS(
      `@keyframes linear { from { opacity: 0; } to { opacity: 1; } }
      ${keyframes}
      .dup-kw { --a: linear linear; animation: var(--a); }
      .none-fill { --b: slide-in 1s none; animation: var(--b); }
      .both-none { --c: both NONE; animation: var(--c); }
      .only-none { --d: NONE; animation: var(--d); }`,
      { inlineVariables: false },
    );

    render(<View testID={testID} className="dup-kw" />);
    expect(style()).toMatchObject({
      animationTimingFunction: "linear",
      animationName: { from: { opacity: 0 }, to: { opacity: 1 } },
    });

    screen.rerender(<View testID={testID} className="none-fill" />);
    expect(style()).toMatchObject({
      animationName: horizontal,
      animationDuration: 1000,
      animationFillMode: "none",
    });

    screen.rerender(<View testID={testID} className="both-none" />);
    expect(style()).toMatchObject({
      animationName: "none",
      animationFillMode: "both",
    });

    screen.rerender(<View testID={testID} className="only-none" />);
    expect(style()).toMatchObject({
      animationName: "none",
      animationFillMode: "none",
    });
  });

  test("a shared time variable works for both transition-duration and animation shorthand", () => {
    registerCSS(
      `${keyframes}
      .motion {
        --d: 1s;
        transition-duration: var(--d);
        animation: slide-in var(--d) 2;
      }`,
      { inlineVariables: false },
    );
    render(<View testID={testID} className="motion" />);
    expect(style()).toMatchObject({
      transitionDuration: 1000,
      animationName: horizontal,
      animationDuration: 1000,
      animationDelay: 0,
      animationIterationCount: 2,
    });
  });

  test("a time variable read through another variable stays a duration after transition-duration reads it", () => {
    registerCSS(
      `${keyframes}
      .motion {
        --d: 1s;
        --e: var(--d);
        transition-duration: var(--e);
        animation: slide-in var(--e);
      }`,
      { inlineVariables: false },
    );
    render(<View testID={testID} className="motion" />);
    expect(style()).toMatchObject({
      transitionDuration: 1000,
      animationName: horizontal,
      animationDuration: 1000,
      animationIterationCount: 1,
    });
  });

  test("animation before transition-duration does not leak tagged <time> objects", () => {
    registerCSS(
      `${keyframes}
      .motion {
        --d: 1s;
        --e: var(--d);
        animation: slide-in var(--e);
        transition-duration: var(--e);
      }`,
      { inlineVariables: false },
    );
    render(<View testID={testID} className="motion" />);
    const result = style();
    expect(result?.transitionDuration).toBe(1000);
    expect(result).toMatchObject({
      animationName: horizontal,
      animationDuration: 1000,
      animationIterationCount: 1,
    });
  });

  test(":root and inherited time variables stay durations after transition-duration reads them", () => {
    registerCSS(
      `${keyframes}
      :root { --anim-root-d: 1s; --anim-root-e: var(--anim-root-d); }
      .parent { --parent-d: 750ms; --parent-e: var(--parent-d); }
      .root-motion { transition-duration: var(--anim-root-e); animation: slide-in var(--anim-root-e); }
      .inherited-motion { transition-duration: var(--parent-e); animation: slide-in var(--parent-e); }`,
      { inlineVariables: false },
    );

    render(<View testID={testID} className="root-motion" />);
    expect(style()).toMatchObject({
      transitionDuration: 1000,
      animationName: horizontal,
      animationDuration: 1000,
      animationIterationCount: 1,
    });

    screen.rerender(
      <View className="parent">
        <View testID={testID} className="inherited-motion" />
      </View>,
    );
    expect(style()).toMatchObject({
      transitionDuration: 750,
      animationName: horizontal,
      animationDuration: 750,
      animationIterationCount: 1,
    });
  });

  test("animation in a later or !important rule still sees raw time variables, and keyframes see clean variables", () => {
    registerCSS(
      `@keyframes fade-var { from { opacity: var(--o); } to { opacity: 1; } }
      .base { --d: 1s; --e: var(--d); --o: 0.25; transition-duration: var(--e); }
      .override { animation: fade-var var(--e) !important; }`,
      { inlineVariables: false },
    );
    render(<View testID={testID} className="base override" />);
    expect(style()).toMatchObject({
      transitionDuration: 1000,
      animationName: { from: { opacity: 0.25 }, to: { opacity: 1 } },
      animationDuration: 1000,
      animationIterationCount: 1,
    });
  });

  test.each([
    [
      "<time> before min() sharing the same variable",
      "var(--d) min(var(--d), var(--e))",
      500,
      250,
      1,
    ],
    [
      "min() before <time> sharing the same variable",
      "min(var(--d), var(--e)) var(--d)",
      250,
      500,
      1,
    ],
    [
      "min() over numbers stays an iteration count after <time>",
      "var(--d) min(var(--n), 4)",
      500,
      0,
      2,
    ],
  ] as const)(
    "sibling <time> and nested min() in the shorthand: %s",
    (_label, shorthand, duration, delay, iterationCount) => {
      registerCSS(
        `${keyframes} .motion { --d: 500ms; --e: 250ms; --n: 2; animation: slide-in ${shorthand}; }`,
        { inlineVariables: false },
      );
      render(<View testID={testID} className="motion" />);
      expect(style()).toMatchObject({
        animationName: horizontal,
        animationDuration: duration,
        animationDelay: delay,
        animationIterationCount: iterationCount,
      });
    },
  );

  test.each([
    ["<time> * <number> is a duration", "calc(var(--d) * 2) 3", 1000, 3],
    ["<time> / <number> is a duration", "calc(var(--d) / 2) 3", 250, 3],
    ["<time> + <time> is a duration", "calc(var(--d) + var(--d)) 3", 1000, 3],
    [
      "<time> / <time> is an iteration count",
      "1s calc(var(--d) / var(--e))",
      1000,
      2,
    ],
    [
      "<time> / <time> after a delay is an iteration count",
      "1s 250ms calc(var(--d) / var(--e))",
      1000,
      2,
    ],
    [
      "<number> * <number> is an iteration count",
      "1s calc(var(--n) * 3)",
      1000,
      6,
    ],
  ] as const)(
    "calc() in the shorthand: %s",
    (_label, shorthand, duration, iterationCount) => {
      registerCSS(
        `${keyframes} .motion { --d: 500ms; --e: 250ms; --n: 2; animation: slide-in ${shorthand}; }`,
        { inlineVariables: false },
      );
      render(<View testID={testID} className="motion" />);
      expect(style()).toMatchObject({
        animationName: horizontal,
        animationDuration: duration,
        animationIterationCount: iterationCount,
      });
    },
  );

  test.each([
    ["<time> + <number>", "calc(var(--d) + 2)"],
    ["<time> * <time>", "calc(var(--d) * var(--d))"],
    ["<number> / <time>", "calc(2 / var(--d))"],
  ])("calc() in the shorthand: %s is invalid", (_label, value) => {
    registerCSS(
      `${keyframes} .motion { --d: 500ms; animation: slide-in 1s ${value}; }`,
      { inlineVariables: false },
    );
    render(<View testID={testID} className="motion" />);
    expect(style()?.animationName).toBeUndefined();
  });

  test.each([
    ["unresolved var in shorthand", "animation: var(--missing) 1s linear;"],
    ["negative duration", "--a: slide-in -1s; animation: var(--a);"],
    ["negative iteration count", "--a: slide-in 1s -2; animation: var(--a);"],
    ["three time values", "--a: slide-in 1s 250ms 500ms; animation: var(--a);"],
    ["two animation names", "--a: slide-in slide-down; animation: var(--a);"],
    ["percentage token", "--a: slide-in 1s 50%; animation: var(--a);"],
  ] as const)("rejects invalid animation shorthand: %s", (_label, decls) => {
    registerCSS(`${keyframes} .motion { ${decls} }`, {
      inlineVariables: false,
    });
    render(<View testID={testID} className="motion" />);
    expect(style()?.animationName).toBeUndefined();
    expect(style()?.animationDuration).toBeUndefined();
  });
});

test.each([
  ["var()", "width", "var(--w)", "--w: 7px", "--w: 9px", 7, 9],
  ["a fallback", "width", "var(--w, 3px)", "--w: 7px", "--w: 9px", 7, 9],
  ["em", "width", "2em", "font-size: 20px", "font-size: 30px", 40, 60],
  [
    "currentcolor",
    "color",
    "currentcolor",
    "color: red",
    "color: blue",
    "#f00",
    "#00f",
  ],
])(
  "keyframes read what the parent provides: %s",
  (_label, property, value, first, second, before, after) => {
    registerCSS(
      `.first { ${first}; } .second { ${second}; }
      .motion { animation: grow 1s; }
      @keyframes grow { from { ${property}: ${value}; } to { opacity: 0.5; } }`,
    );
    const child = <View testID={testID} className="motion" />;
    const { rerender } = render(<View className="first">{child}</View>);
    expect(style()?.animationName).toMatchObject([
      { from: { [property]: before } },
    ]);

    rerender(<View className="second">{child}</View>);
    expect(style()?.animationName).toMatchObject([
      { from: { [property]: after } },
    ]);
  },
);

test("keyframes from a later stylesheet read the parent's variables", () => {
  // Declared twice, as the compiler drops a variable with one value that its own stylesheet doesn't read
  registerCSS(`
    .first { --w: 7px; } .second { --w: 9px; }
    .motion { animation: later 1s; }
  `);
  const child = <View testID={testID} className="motion" />;
  const { rerender } = render(<View className="first">{child}</View>);
  // Keyframes stay registered between tests, so no other test can use this name
  expect(style()?.animationName).toEqual([{}]);

  act(() => {
    registerCSS(`@keyframes later { from { width: var(--w); } }`);
  });
  expect(style()?.animationName).toMatchObject([{ from: { width: 7 } }]);

  rerender(<View className="second">{child}</View>);
  expect(style()?.animationName).toMatchObject([{ from: { width: 9 } }]);
});
