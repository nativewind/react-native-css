import {
  startTransition,
  StrictMode,
  Suspense,
  use,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  Platform,
  Animated as RNAnimated,
  Text as RNText,
  View as RNView,
  type ViewProps,
} from "react-native";

import { act, render, screen } from "@testing-library/react-native";
import { styled } from "react-native-css";
import { FlatList } from "react-native-css/components/FlatList";
import { Pressable } from "react-native-css/components/Pressable";
import { ScrollView } from "react-native-css/components/ScrollView";
import { Text } from "react-native-css/components/Text";
import { TextInput } from "react-native-css/components/TextInput";
import { View } from "react-native-css/components/View";
import { registerCSS } from "react-native-css/jest";
import { StyleCollection } from "react-native-css/native-internal";
import { vars } from "react-native-css/runtime";
import Animated from "react-native-reanimated";

import { remountWarning, trackRemounts } from "./_remounts";

// The real Text renders another component once it has a press handler, and Jest's mock doesn't
jest.unmock("react-native/Libraries/Text/Text");

const { log, MountCounter, renderChanges } = trackRemounts();

beforeEach(() => {
  registerCSS(
    `@keyframes fade { from { opacity: 0; } to { opacity: 1; } }
    .variable { --gap: 8px; }
    .variable-elsewhere { --gap: 4px; }
    .container { container-type: inline-size; }
    .animation { animation: fade 1s linear; }
    .transition { transition: opacity 1s; }
    .press:active { opacity: 0.5; }
    .plain { margin: 2px; }
    .reads-gap { padding: var(--gap); }
    @media (prefers-color-scheme: dark) {
      .dark-variable { --gap: 8px; }
      .dark-container { container-type: inline-size; }
      .dark-transition { transition: opacity 1s; }
      .dark-press:active { opacity: 0.5; }
    }
    .off-variable[aria-disabled="true"] { --gap: 8px; }
    .off-container[aria-disabled="true"] { container-type: inline-size; }
    .off-transition[aria-disabled="true"] { transition: opacity 1s; }`,
    { inlineVariables: false },
  );
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Props = Record<string, any>;
const onPress = jest.fn();

const Styled = styled(RNView, { className: "style" });
const AnimatedView = styled(Animated.View as unknown as typeof RNView, {
  className: "style",
});

const components = {
  View: (props: Props) => (
    <View {...props}>
      <MountCounter />
    </View>
  ),
  Text: (props: Props) => (
    <Text {...props}>
      <MountCounter />
    </Text>
  ),
  TextInput: (props: Props) => (
    <TextInput {...props}>
      <MountCounter />
    </TextInput>
  ),
  ScrollView: (props: Props) => (
    <ScrollView {...props}>
      <MountCounter />
    </ScrollView>
  ),
  FlatList: (props: Props) => (
    <FlatList
      {...props}
      data={[]}
      renderItem={() => null}
      ListHeaderComponent={<MountCounter />}
    />
  ),
  Pressable: (props: Props) => (
    <Pressable {...props}>
      <MountCounter />
    </Pressable>
  ),
  styled: (props: Props) => (
    <Styled {...props}>
      <MountCounter />
    </Styled>
  ),
};

type ComponentName = keyof typeof components;
type Kind = keyof typeof remountWarning;

// Whether adding the class re-mounts the children
const cases: [string, Kind, ComponentName[]][] = [
  ["variable", "variable", ["View", "Text", "Pressable", "styled"]],
  ["container", "container", Object.keys(components) as ComponentName[]],
  ["animation", "animation", Object.keys(components) as ComponentName[]],
  ["transition", "animation", Object.keys(components) as ComponentName[]],
  // A View is swapped for a Pressable, and Text swaps its own component. A styled() View is a View
  ["press", "pressable", ["View", "Text", "styled"]],
];

describe.each(Object.keys(components) as ComponentName[])("%s", (name) => {
  const element = (props: Props) => components[name](props);

  test.each(cases)(
    "warns about '%s' only when it re-mounts",
    (className, kind, remounting) => {
      const remounts = remounting.includes(name) ? 1 : 0;
      const [added, repeated, removed] = renderChanges(
        element({ className: "plain" }),
        element({ className }),
        element({ className }),
        element({ className: "plain" }),
      );

      expect(added).toEqual({
        logs: remounts
          ? [remountWarning[kind](`className '${className}'`)]
          : [],
        remounts,
      });
      expect(repeated).toEqual({ logs: [], remounts: 0 });
      // A View stays a Pressable once it has been one
      const back = kind === "pressable" ? 0 : remounts;
      expect(removed).toEqual({
        logs: back ? [remountWarning[kind]("className 'plain'")] : [],
        remounts: back,
      });
    },
  );

  test.each([
    ["will-change-variable", "variable"],
    ["will-change-container", "container"],
    ["will-change-animation", "animation"],
    ["will-change-pressable", "press"],
  ])("%s keeps '%s' from re-mounting or warning", (marker, className) => {
    expect(
      renderChanges(
        element({ className: marker }),
        element({ className: `${marker} ${className}` }),
        element({ className: marker }),
      ),
    ).toEqual([
      { logs: [], remounts: 0 },
      { logs: [], remounts: 0 },
    ]);
  });
});

test("names both classes for a group that has to be a Pressable, as on a TV", () => {
  const isTV = jest.spyOn(Platform, "isTV", "get").mockReturnValue(true);
  registerCSS(`.group:active .child { margin: 1px; }`);
  const both = "will-change-container will-change-pressable";

  expect(
    renderChanges(
      components.View({ className: "plain" }),
      components.View({ className: "group" }),
    ),
  ).toEqual([
    {
      logs: [remountWarning.pressableContainer("className 'group'")],
      remounts: 1,
    },
  ]);
  screen.unmount();
  expect(
    renderChanges(
      components.View({ className: both }),
      components.View({ className: `${both} group` }),
    ),
  ).toEqual([{ logs: [], remounts: 0 }]);
  isTV.mockRestore();
});

// The class names of each className prop, and the ones the warning names
const twoProps: [string, (first: string, second: string) => ReactElement][] = [
  [
    "ScrollView",
    (className, contentContainerClassName) =>
      components.ScrollView({ className, contentContainerClassName }),
  ],
  [
    "FlatList",
    (className, contentContainerClassName) =>
      components.FlatList({ className, contentContainerClassName }),
  ],
];

describe.each(twoProps)("%s with two className props", (_name, element) => {
  test.each(["container", "animation"] as const)(
    "warns once about a %s on either, naming both",
    (kind) => {
      for (const [first, second] of [
        [kind, "plain"],
        ["plain", kind],
      ] as const) {
        const [added] = renderChanges(
          element("plain", "plain"),
          element(first, second),
        );

        expect(added).toEqual({
          logs: [
            remountWarning[kind](
              `className '${first}', contentContainerClassName '${second}'`,
            ),
          ],
          remounts: 1,
        });
      }
    },
  );

  test("says nothing when a rule moves between them", () => {
    expect(
      renderChanges(
        element("container", "plain"),
        element("plain", "container"),
      ),
    ).toEqual([{ logs: [], remounts: 0 }]);
  });
});

describe("vars()", () => {
  const element = (className: string | undefined, style?: ReactNode | object) =>
    components.View({ className, style });

  test.each([
    ["reads-gap", "className 'reads-gap'"],
    [undefined, "an inline style"],
  ])(
    "beside className %s warns when added or removed, not when changed",
    (className, named) => {
      const warned = { logs: [remountWarning.variable(named)], remounts: 1 };

      expect(
        renderChanges(
          element(className),
          element(className, vars({ "--gap": 8 })),
          element(className, vars({ "--gap": 4 })),
          element(className),
        ),
      ).toEqual([warned, { logs: [], remounts: 0 }, warned]);
    },
  );

  test("re-rendering a className with new values says nothing", () => {
    expect(
      renderChanges(
        element("plain", vars({ "--gap": 8 })),
        element("plain", vars({ "--gap": 8 })),
      ),
    ).toEqual([{ logs: [], remounts: 0 }]);
  });
});

test("removing the only class names the prop that had it", () => {
  expect(
    renderChanges(
      components.View({ className: "variable" }),
      components.View({}),
    ),
  ).toEqual([
    {
      logs: [remountWarning.variable("className 'variable'")],
      remounts: 1,
    },
  ]);
});

test.each([
  ["without press handlers", {}, 1],
  ["with its own onPress", { onPress }, 0],
  ["with its own onLongPress", { onLongPress: onPress }, 0],
  ["that is disabled", { disabled: true }, 0],
  ["that is aria-disabled", { "aria-disabled": true }, 0],
])("a Text %s taking an :active rule", (_label, props, remounts) => {
  const [added, repeated] = renderChanges(
    components.Text({ className: "plain", ...props }),
    components.Text({ className: "press", ...props }),
    components.Text({ className: "press", ...props }),
  );

  expect(added).toEqual({
    logs: Array(remounts).fill(remountWarning.pressable("className 'press'")),
    remounts,
  });
  expect(repeated).toEqual({ logs: [], remounts: 0 });
});

test("a View with its own onPress already is a Pressable", () => {
  expect(
    renderChanges(
      components.View({ className: "plain", onPress }),
      components.View({ className: "press", onPress }),
    ),
  ).toEqual([{ logs: [], remounts: 0 }]);
});

test("an onPress leaving as an :active rule arrives keeps the Pressable", () => {
  expect(
    renderChanges(
      components.View({ className: "plain", onPress }),
      components.View({ className: "press" }),
    ),
  ).toEqual([{ logs: [], remounts: 0 }]);
});

test("an Animated component takes an animation without re-mounting or warning", () => {
  const element = (className: string) => (
    <AnimatedView className={className}>
      <MountCounter />
    </AnimatedView>
  );

  expect(renderChanges(element("plain"), element("animation"))).toEqual([
    { logs: [], remounts: 0 },
  ]);
});

test("StrictMode warns once", () => {
  const element = (className: string) => (
    <StrictMode>{components.View({ className })}</StrictMode>
  );

  const [added] = renderChanges(element("plain"), element("container"));

  expect(added?.logs).toEqual([
    remountWarning.container("className 'container'"),
  ]);
});

test("a production build re-mounts without the warning", () => {
  const environment = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";

  try {
    expect(
      renderChanges(
        components.View({ className: "plain" }),
        components.View({ className: "container" }),
      ),
    ).toEqual([{ logs: [], remounts: 1 }]);
  } finally {
    process.env.NODE_ENV = environment;
  }
});

// ScrollView and FlatList always render the variable provider, but a styled() component adds it when needed
test("a styled() component with two className props warns once about a variable", () => {
  const Card = styled(RNView, {
    className: "style",
    hitSlopClassName: "hitSlop",
  });
  const element = (hitSlopClassName: string) => (
    <Card className="plain" hitSlopClassName={hitSlopClassName}>
      <MountCounter />
    </Card>
  );

  expect(renderChanges(element("plain"), element("variable"))).toEqual([
    {
      logs: [
        remountWarning.variable(
          "className 'plain', hitSlopClassName 'variable'",
        ),
      ],
      remounts: 1,
    },
  ]);
});

test.each([true, false])(
  "a custom property warns only if it is kept for runtime (inlineVariables: %s)",
  (inline) => {
    registerCSS(
      `.custom { --gap: 8px; padding: var(--gap); }`,
      inline ? {} : { inlineVariables: false },
    );
    const remounts = inline ? 0 : 1;

    expect(
      renderChanges(
        components.View({}),
        components.View({ className: "custom" }),
      ),
    ).toEqual([
      {
        logs: remounts ? [remountWarning.variable("className 'custom'")] : [],
        remounts,
      },
    ]);
  },
);

// A rule that doesn't match can still change how the element is rendered, but not always
describe.each(Object.keys(components) as ComponentName[])(
  "%s with a rule that doesn't match",
  (name) => {
    test.each([
      "dark-variable",
      "dark-container",
      "dark-transition",
      "dark-press",
      "off-variable",
      "off-container",
      "off-transition",
    ])("'%s' warns only when it re-mounts", (className) => {
      for (const base of ["plain", "reads-gap"]) {
        const element = (classNames: string) =>
          components[name]({ className: classNames });
        const changes = renderChanges(
          element(base),
          element(`${base} ${className}`),
          element(base),
          element(`${base} ${className}`),
          element(base),
        );

        for (const { logs, remounts } of changes) {
          expect(logs).toHaveLength(remounts);
        }
      }
    });
  },
);

test.each([
  ["from the first render", [{ onPress }]],
  ["added later", [{ className: "plain" }, { className: "plain", onPress }]],
])(
  "a View whose onPress, %s, leaves as an :active rule arrives keeps the Pressable",
  (_label, before) => {
    const changes = renderChanges(
      ...([...before, { className: "press" }].map((props) =>
        components.View(props),
      ) as [ReactElement, ...ReactElement[]]),
    );

    expect(changes.at(-1)).toEqual({ logs: [], remounts: 0 });
  },
);

test("a View whose onPress left before an :active rule arrives warns", () => {
  expect(
    renderChanges(
      components.View({ className: "plain", onPress }),
      components.View({ className: "plain" }),
      components.View({ className: "press" }),
    ).at(-1),
  ).toEqual({
    logs: [remountWarning.pressable("className 'press'")],
    remounts: 1,
  });
});

test("an :active rule that reaches a group after its onPress did says nothing", () => {
  registerCSS(`.group:active .child { margin: 1px; }`);

  expect(
    renderChanges(
      components.View({ className: "group" }),
      components.View({ className: "group", onPress }),
      components.View({ className: "group press", onPress }),
    ),
  ).toEqual([
    { logs: [], remounts: 1 },
    { logs: [], remounts: 0 },
  ]);
});

test("a rule change that is replaced before it shows says nothing", () => {
  const element = (className: string) => components.View({ className });
  render(element("plain"));

  act(() => {
    StyleCollection.styles("plain").set([{ s: [1], v: [["gap", 1]] }]);
    screen.rerender(element("reads-gap"));
  });

  expect(log).not.toHaveBeenCalled();
});

test("a render that is discarded says nothing, then or later", () => {
  const never = new Promise<never>(jest.fn());
  const Suspends = () => use(never);
  const element = (className: string, suspends = false) => (
    <Suspense fallback={null}>
      <View className={className}>
        <MountCounter />
        {suspends && <Suspends />}
      </View>
    </Suspense>
  );
  render(element("plain"));

  act(() => {
    startTransition(() => {
      screen.rerender(element("press", true));
    });
  });
  screen.rerender(element("reads-gap"));

  expect(log).not.toHaveBeenCalled();
});

test("an inline direction warns only where it adds the provider", () => {
  const changes = (name: ComponentName) =>
    renderChanges(
      components[name]({ className: "plain" }),
      components[name]({ className: "plain", style: { direction: "rtl" } }),
    );

  expect(changes("View")).toEqual([
    {
      logs: [expect.stringContaining("an inline style added a direction")],
      remounts: 1,
    },
  ]);
  expect(changes("ScrollView")).toEqual([{ logs: [], remounts: 0 }]);
});

test("a className of only spaces isn't named", () => {
  expect(
    renderChanges(
      components.View({ className: "variable" }),
      components.View({ className: " " }),
    ),
  ).toEqual([
    { logs: [remountWarning.variable("className 'variable'")], remounts: 1 },
  ]);
});

test.each([
  ["Animated.Text", RNAnimated.Text, 1],
  ["an animated Text", RNAnimated.createAnimatedComponent(RNText), 1],
  ["Reanimated's Text", Animated.createAnimatedComponent(RNText), 1],
  // In an app, Animated.View renders our View
  ["animated View", RNAnimated.createAnimatedComponent(View), 1],
  ["component that renders a View", (props: object) => <View {...props} />, 1],
  ["component that renders a Text", (props: object) => <Text {...props} />, 1],
  [
    "component that renders a Pressable",
    (props: object) => <Pressable {...props} />,
    0,
  ],
  ["React Native Animated.View", RNAnimated.View, 0],
])("a styled() %s taking an :active rule", (_label, component, remounts) => {
  const Label = styled(component as unknown as typeof RNText, {
    className: "style",
  });
  const element = (className: string) => (
    <Label className={className}>
      <MountCounter />
    </Label>
  );

  expect(renderChanges(element("plain"), element("press"))).toEqual([
    {
      logs: Array(remounts).fill(remountWarning.pressable("className 'press'")),
      remounts,
    },
  ]);
});

test("a View whose parent hands it a press handler of its own doesn't warn", () => {
  const Label = styled(
    (props: ViewProps & { onPress?: () => void }) => <View {...props} />,
    {
      className: "style",
    },
  );

  expect(
    renderChanges(
      <Label className="plain">
        <MountCounter />
      </Label>,
      <Label className="plain" onPress={jest.fn()}>
        <MountCounter />
      </Label>,
    ),
  ).toEqual([{ logs: [], remounts: 1 }]);
});
