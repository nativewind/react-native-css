import { StrictMode, type ReactElement, type ReactNode } from "react";
import { View as RNView } from "react-native";

import { styled } from "react-native-css";
import { FlatList } from "react-native-css/components/FlatList";
import { Pressable } from "react-native-css/components/Pressable";
import { ScrollView } from "react-native-css/components/ScrollView";
import { Text } from "react-native-css/components/Text";
import { TextInput } from "react-native-css/components/TextInput";
import { View } from "react-native-css/components/View";
import { registerCSS } from "react-native-css/jest";
import { vars } from "react-native-css/runtime";
import Animated from "react-native-reanimated";

import { remountWarning, trackRemounts } from "./_remounts";

const { MountCounter, renderChanges } = trackRemounts();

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
    .reads-gap { padding: var(--gap); }`,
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
  // Only a View is swapped for a Pressable. A styled() View is one, and Text is tested below
  ["press", "pressable", ["View", "styled"]],
];

describe.each(Object.keys(components) as ComponentName[])("%s", (name) => {
  const element = (props: Props) => components[name](props);

  test.each(cases)(
    "warns about '%s' only when it re-mounts",
    (className, kind, remounting) => {
      if (name === "Text" && className === "press") return;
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

// The real Text renders another component once it has a press handler, but Jest's mock doesn't, so only the warning shows here
test.each([
  ["without press handlers", {}, 1],
  ["with its own onPress", { onPress }, 0],
  ["with its own onLongPress", { onLongPress: onPress }, 0],
  ["that is disabled", { disabled: true }, 0],
])("a Text %s taking an :active rule", (_label, props, warnings) => {
  const [added, repeated] = renderChanges(
    components.Text({ className: "plain", ...props }),
    components.Text({ className: "press", ...props }),
    components.Text({ className: "press", ...props }),
  );

  expect(added?.logs).toEqual(
    Array(warnings).fill(remountWarning.pressable("className 'press'")),
  );
  expect(repeated?.logs).toEqual([]);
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
