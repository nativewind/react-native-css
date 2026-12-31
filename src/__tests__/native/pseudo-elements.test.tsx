import { useEffect } from "react";

import { act, render, screen } from "@testing-library/react-native";
import { compile, type CompilerOptions } from "react-native-css/compiler";
import { TextInput } from "react-native-css/components/TextInput";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";
import { StyleCollection } from "react-native-css/native";
import { colorScheme } from "react-native-css/runtime";

const controlTestID = "control";

const propsWithoutTestID = (id: string): Record<string, unknown> => {
  const { testID: _testID, ...props } = screen.getByTestId(id).props;
  return props;
};

// Prop names first: a leaked container wraps the children in a provider whose full diff exhausts the heap
const expectIndistinguishableFromControl = () => {
  const host = propsWithoutTestID(testID);
  const control = propsWithoutTestID(controlTestID);

  expect(Object.keys(host).sort()).toStrictEqual(Object.keys(control).sort());
  expect(host).toStrictEqual(control);
};

describe("declarations a pseudo-element cannot express never reach the host", () => {
  test("::selection { color } does not publish currentcolor to the subtree", () => {
    registerCSS(`
      .sel::selection { color: #ff0000; }
      .child { color: currentColor; }
    `);

    render(
      <View>
        <View className="sel">
          <View testID={testID} className="child" />
        </View>
        <View testID={controlTestID} className="child" />
      </View>,
    );

    expectIndistinguishableFromControl();
  });

  test("::selection { font-size } does not become the element's em base", () => {
    registerCSS(`
      .a::selection { font-size: 40px; }
      .a { width: 2em; }
      .control { width: 2em; }
    `);

    render(
      <View>
        <View testID={testID} className="a" />
        <View testID={controlTestID} className="control" />
      </View>,
    );

    expectIndistinguishableFromControl();
  });

  test("::selection { animation } does not render the host as animated", () => {
    registerCSS(`.a::selection { animation: spin 1s; }`);

    render(
      <View>
        <View testID={testID} className="a" />
        <View testID={controlTestID} className="unstyled" />
      </View>,
    );

    expectIndistinguishableFromControl();
  });

  test("::selection { container-name } does not turn the host into a container", () => {
    registerCSS(`
      .a::selection { color: #ff0000; container-name: foo; }
      .control::selection { color: #ff0000; }
    `);

    render(
      <View>
        <View testID={testID} className="a" />
        <View testID={controlTestID} className="control" />
      </View>,
    );

    expectIndistinguishableFromControl();
  });

  // A plan is cached the second time a className renders
  test("a cached className plan does not publish a pseudo-element's variables either", () => {
    registerCSS(`
      .a::placeholder { color: #ff0000; --x: #ff0000; }
      .child { border-color: currentColor; color: var(--x, #0000ff); }
    `);

    render(
      <View>
        <View className="a" />
        <View className="a" />
        <View className="a">
          <View testID={testID} className="child" />
        </View>
        <View testID={controlTestID} className="child" />
      </View>,
    );

    expectIndistinguishableFromControl();
  });

  test("::placeholder { color } does not publish currentcolor to the subtree", () => {
    registerCSS(`
      .a::placeholder { color: #ff0000; }
      .child { color: currentColor; }
    `);

    render(
      <View>
        <TextInput className="a">
          <View testID={testID} className="child" />
        </TextInput>
        <View testID={controlTestID} className="child" />
      </View>,
    );

    expectIndistinguishableFromControl();
  });
});

describe("the declaration a pseudo-element can express reaches its prop", () => {
  test("::selection { color } reaches selectionColor", () => {
    registerCSS(`.a::selection { color: #ff0000; }`);

    render(<TextInput testID={testID} className="a" />);

    expect(screen.getByTestId(testID).props).toStrictEqual({
      children: undefined,
      selectionColor: "#f00",
      style: {},
      testID,
    });
  });

  test("::placeholder { color } reaches placeholderTextColor", () => {
    registerCSS(`.a::placeholder { color: #ff0000; }`);

    render(<TextInput testID={testID} className="a" />);

    expect(screen.getByTestId(testID).props).toStrictEqual({
      children: undefined,
      placeholderTextColor: "#f00",
      style: {},
      testID,
    });
  });

  test("light-dark() reaches selectionColor in either scheme, never the host", () => {
    registerCSS(
      `:root { color-scheme: light dark; } .a::selection { color: light-dark(#123456, #654321); }`,
    );

    render(<TextInput testID={testID} className="a" />);
    const component = screen.getByTestId(testID);

    expect(component.props).toStrictEqual({
      children: undefined,
      selectionColor: "#123456",
      style: {},
      testID,
    });

    act(() => {
      colorScheme.set("dark");
    });

    expect(component.props).toStrictEqual({
      children: undefined,
      selectionColor: "#654321",
      style: {},
      testID,
    });
  });
});

const pseudoElements = [
  {
    selector: "::selection",
    property: "color",
    prop: "selectionColor",
  },
  {
    selector: "::placeholder",
    property: "color",
    prop: "placeholderTextColor",
  },
] as const;

const inlineVariablesModes = [
  ["on", {}],
  ["off", { inlineVariables: false }],
] as const satisfies readonly (readonly [string, CompilerOptions])[];

// CSS Pseudo-Elements 4 §3.5: a pseudo-element's own custom properties win, the rest come from its originating element
describe.each(pseudoElements)(
  "$selector custom properties",
  ({ selector, property, prop }) => {
    const other = pseudoElements.find((entry) => entry.selector !== selector);

    describe.each(inlineVariablesModes)(
      "with inline variables %s",
      (_mode, options) => {
        const propOf = (css: string): unknown => {
          registerCSS(css, options);

          render(
            <View className="p">
              <TextInput testID={testID} className="a" />
            </View>,
          );

          return screen.getByTestId(testID).props[prop];
        };

        test.each([
          [
            "apply to its own declaration",
            `.a${selector} { --x: #123456; ${property}: var(--x); }`,
          ],
          [
            "apply across its rules",
            `.a${selector} { --x: #123456; } .a${selector} { ${property}: var(--x); }`,
          ],
          [
            "win over the originating element's",
            `.a { --x: #654321; } .a${selector} { --x: #123456; ${property}: var(--x); }`,
          ],
          [
            "win over an ancestor's",
            `.p { --x: #654321; } .a${selector} { --x: #123456; ${property}: var(--x); }`,
          ],
          [
            "cascade by importance",
            `.a${selector} { --x: #123456 !important; } .a${selector} { --x: #654321; ${property}: var(--x); }`,
          ],
          [
            "fall back to the originating element's",
            `.a { --x: #123456; } .a${selector} { ${property}: var(--x); }`,
          ],
          [
            "fall back to an ancestor's",
            `.p { --x: #123456; } .a${selector} { ${property}: var(--x); }`,
          ],
          [
            "fall back to the root's",
            `:root { --root: #123456; } .a${selector} { ${property}: var(--root); }`,
          ],
        ])("%s", (_name, css) => {
          expect(propOf(css)).toBe("#123456");
        });

        test("are not inherited from a parent's pseudo-element", () => {
          expect(
            propOf(
              `.p${selector} { --x: #123456; } .a${selector} { ${property}: var(--x, #654321); }`,
            ),
          ).toBe("#654321");
        });

        test("follow their media query", () => {
          expect(
            propOf(
              `.a${selector} { --x: #123456; ${property}: var(--x); } @media (prefers-color-scheme: dark) { .a${selector} { --x: #654321; } }`,
            ),
          ).toBe("#123456");

          act(() => {
            colorScheme.set("dark");
          });

          expect(screen.getByTestId(testID).props[prop]).toBe("#654321");
        });

        test("never reach the originating element", () => {
          registerCSS(
            `.a${selector} { --x: #123456; } .a { background-color: var(--x, #654321); }`,
            options,
          );

          render(<View testID={testID} className="a" />);

          expect(screen.getByTestId(testID).props.style).toStrictEqual({
            backgroundColor: "#654321",
          });
        });

        test("never reach a descendant", () => {
          registerCSS(
            `.a${selector} { --x: #123456; } .child { background-color: var(--x, #654321); }`,
            options,
          );

          render(
            <View className="a">
              <View testID={testID} className="child" />
            </View>,
          );

          expect(screen.getByTestId(testID).props.style).toStrictEqual({
            backgroundColor: "#654321",
          });
        });

        test("never reach the element's other pseudo-element", () => {
          expect(other).toBeDefined();

          registerCSS(
            `.a${selector} { --x: #123456; } .a${other?.selector} { ${other?.property}: var(--x, #654321); }`,
            options,
          );

          render(<TextInput testID={testID} className="a" />);

          expect(screen.getByTestId(testID).props[other?.prop ?? prop]).toBe(
            "#654321",
          );
        });
      },
    );
  },
);

const stylesheetRoutes = [
  [
    "registered",
    (css: string, options: CompilerOptions) => {
      registerCSS(css, options);
    },
  ],
  // Metro injects the stylesheet as JSON, which writes null for an array hole
  [
    "over the wire",
    (css: string, options: CompilerOptions) => {
      const stylesheet = compile(css, options).stylesheet();
      StyleCollection.inject(
        JSON.parse(JSON.stringify(stylesheet)) as typeof stylesheet,
      );
    },
  ],
] as const;

// selectionColor is the highlight, which CSS styles with background-color. color is the fallback
describe.each(stylesheetRoutes)("::selection, %s", (_route, register) => {
  describe.each(inlineVariablesModes)(
    "with inline variables %s",
    (_mode, options) => {
      // The first render of a className takes another path than the ones after it
      const selectionColors = (css: string, className = "a") => {
        register(css, options);

        render(
          <>
            <TextInput testID="first" className={className} />
            <TextInput testID="second" className={className} />
            <TextInput testID="third" className={className} />
          </>,
        );

        return ["first", "second", "third"].map(
          (id) => screen.getByTestId(id).props,
        );
      };

      test.each([
        ["color", `.a::selection { color: #111111 }`, "#111"],
        [
          "background-color",
          `.a::selection { background-color: #222222 }`,
          "#222",
        ],
        [
          "color before background-color",
          `.a::selection { color: #111111; background-color: #222222 }`,
          "#222",
        ],
        [
          "color after background-color",
          `.a::selection { background-color: #222222; color: #111111 }`,
          "#222",
        ],
        [
          "a more specific color",
          `.a.a.a::selection { color: #111111 } .a::selection { background-color: #222222 }`,
          "#222",
        ],
        [
          "an !important color",
          `.a::selection { color: #111111 !important } .a::selection { background-color: #222222 }`,
          "#222",
        ],
        [
          "both !important",
          `.a::selection { background-color: #222222 !important } .a::selection { color: #111111 !important }`,
          "#222",
        ],
        [
          "two backgrounds",
          `.a::selection { background-color: #222222 } .a::selection { background-color: #333333 }`,
          "#333",
        ],
        [
          "an !important background",
          `.a::selection { background-color: #222222 !important } .a::selection { background-color: #333333 }`,
          "#222",
        ],
        [
          "an !important color over a color",
          `.a::selection { color: #111111 !important } .a::selection { color: #444444 }`,
          "#111",
        ],
        [
          "a variable",
          `.a::selection { --x: #222222; color: #111111; background-color: var(--x) }`,
          "#222",
        ],
        [
          "an undefined variable",
          `.a::selection { color: #111111; background-color: var(--undefined) }`,
          "#111",
        ],
        [
          "an undefined variable under an !important color",
          `.a::selection { color: #111111 !important } .a::selection { background-color: var(--undefined) }`,
          "#111",
        ],
        [
          "an unset background",
          `.a::selection { color: #111111; background-color: unset }`,
          "#111",
        ],
        [
          "an unset background over an earlier one",
          `.a::selection { color: #111111; background-color: #222222 } .a::selection { background-color: unset }`,
          "#111",
        ],
        [
          "an !important unset background over an earlier one",
          `.a::selection { color: #111111; background-color: #222222 } .a::selection { background-color: unset !important }`,
          "#111",
        ],
        [
          "a variable holding unset",
          `.a::selection { --x: unset; color: #111111; background-color: var(--x) } .b::selection { --x: #222222 }`,
          "#111",
        ],
        [
          "transparent",
          `.a::selection { color: #111111; background-color: transparent }`,
          "#0000",
        ],
        [
          "light-dark()",
          `:root { color-scheme: light dark } .a::selection { color: #111111; background-color: light-dark(#222222, #333333) }`,
          "#222",
        ],
        [
          "currentcolor as its own color",
          `.a { color: #444444 } .a::selection { color: #111111; background-color: currentcolor }`,
          "#111",
        ],
        [
          "currentcolor as the element's color",
          `.a { color: #444444 } .a::selection { background-color: currentcolor }`,
          "#444",
        ],
        [
          "currentcolor as a fallback",
          `.a::selection { color: #111111; background-color: var(--undefined, currentcolor) }`,
          "#111",
        ],
        [
          "currentcolor mixed with a color that reads the element's",
          `.a { color: #0000ff } .a::selection { color: color-mix(in srgb, currentcolor 50%, transparent); background-color: currentcolor }`,
          "rgba(0, 0, 255, 0.5)",
        ],
        // The unused .b rules keep the compiler from inlining the variable
        [
          "currentcolor in the ::selection's own variable",
          `.a { color: #444444 } .a::selection { color: #111111; --x: currentcolor; background-color: var(--x) } .b::selection { --x: #222222 }`,
          "#111",
        ],
        [
          "currentcolor in a variable through another",
          `.a { color: #444444 } .a::selection { color: #111111; --x: currentcolor; --y: var(--x); background-color: var(--y) } .b::selection { --x: #222222; --y: #222222 }`,
          "#111",
        ],
        [
          "currentcolor in the element's variable, which the element reads too",
          `.a { color: #444444; --x: currentcolor; border-color: var(--x) } .a::selection { color: #111111; background-color: var(--x) } .b { --x: #222222 }`,
          "#111",
        ],
        [
          "currentcolor in a :root variable",
          `:root { --x: currentcolor } .a { color: #444444 } .a::selection { color: #111111; background-color: var(--x) } .b { --x: #222222 }`,
          "#111",
        ],
        [
          "currentcolor in a variable, without a color of its own",
          `.a { color: #444444 } .a::selection { --x: currentcolor; background-color: var(--x) } .b::selection { --x: #222222 }`,
          "#444",
        ],
        [
          "a variable both of its colors read",
          `.a { color: #444444 } .a::selection { --x: currentcolor; color: var(--x); background-color: var(--undefined) } .b::selection { --x: #222222 }`,
          "#444",
        ],
        [
          "currentcolor beside an !important color",
          `.a::selection { color: #111111 !important } .a::selection { color: #222222; background-color: currentcolor }`,
          "#111",
        ],
        [
          "currentcolor when its own !important color is undefined",
          `.a { color: #444444 } .a::selection { color: #111111; background-color: currentcolor } .a::selection { color: var(--undefined) !important }`,
          "#444",
        ],
        [
          "currentcolor when its own !important color is unset",
          `.a { color: #444444 } .a::selection { color: #111111; background-color: currentcolor } .a::selection { color: unset !important }`,
          "#444",
        ],
        [
          "currentcolor when its own color is undefined",
          `.a { color: #444444 } .a::selection { color: var(--undefined); background-color: currentcolor }`,
          "#444",
        ],
      ])("%s", (_name, css, expected) => {
        for (const props of selectionColors(css)) {
          const { style, testID: _testID, children, ...rest } = props;
          expect(rest).toStrictEqual({ selectionColor: expected });
          expect(children).toBeUndefined();
          // !important styles come as a list
          expect([style].flat()).not.toContainEqual(
            expect.objectContaining({ backgroundColor: expect.anything() }),
          );
        }
      });

      // An :active rule keeps the element off the cached className plan
      test("off the cached path", () => {
        for (const props of selectionColors(
          `.a::selection { color: #111111; background-color: #222222 } .b:active { opacity: 0.5 }`,
          "a b",
        )) {
          expect(props.selectionColor).toBe("#222");
        }
      });

      test("an !important background wins over an explicit selectionColor prop", () => {
        register(
          `.a::selection { background-color: #222222 !important }`,
          options,
        );

        render(
          <TextInput testID={testID} className="a" selectionColor="red" />,
        );

        expect(screen.getByTestId(testID).props.selectionColor).toBe("#222");
      });

      test("an explicit selectionColor prop wins, as it does over color", () => {
        register(
          `.color::selection { color: #111111 } .background::selection { background-color: #222222 }`,
          options,
        );

        render(
          <>
            <TextInput testID="color" className="color" selectionColor="red" />
            <TextInput
              testID="background"
              className="background"
              selectionColor="red"
            />
          </>,
        );

        expect(screen.getByTestId("color").props.selectionColor).toBe("red");
        expect(screen.getByTestId("background").props.selectionColor).toBe(
          "red",
        );
      });
    },
  );
});

test("a ::selection background's currentcolor follows its color in either scheme", () => {
  registerCSS(`
    :root { color-scheme: light dark }
    .a::selection { color: light-dark(#111111, #222222); background-color: currentcolor }
  `);

  render(<TextInput testID={testID} className="a" />);
  expect(screen.getByTestId(testID).props.selectionColor).toBe("#111");

  act(() => {
    colorScheme.set("dark");
  });
  expect(screen.getByTestId(testID).props.selectionColor).toBe("#222");
});

test.each([
  "background-color: light-dark(#111111, #222222); border-color: light-dark(#333333, #444444)",
  "background-color: light-dark(var(--x), #222222); color: light-dark(#333333, #444444)",
])("a light-dark() ::selection background beside another: %s", (body) => {
  registerCSS(`
    :root { color-scheme: light dark }
    .a { --x: #111111 }
    .b { --x: #555555 }
    .a::selection { ${body} }
  `);

  render(<TextInput testID={testID} className="a" />);
  expect(screen.getByTestId(testID).props.selectionColor).toBe("#111");

  act(() => {
    colorScheme.set("dark");
  });
  expect(screen.getByTestId(testID).props.selectionColor).toBe("#222");
});

test("a ::selection background's currentcolor in an ancestor's variable is the ::selection's color", () => {
  registerCSS(`
    .parent { color: #999999; --x: currentcolor }
    .other { --x: #222222 }
    .a { color: #444444 }
    .a::selection { color: #111111; background-color: var(--x) }
  `);

  render(
    <View className="parent">
      <TextInput testID={testID} className="a" />
    </View>,
  );

  expect(screen.getByTestId(testID).props.selectionColor).toBe("#111");
});

test("a ::selection background's currentcolor follows an inherited color", () => {
  registerCSS(
    `.one { color: #111111 } .two { color: #222222 } .a::selection { background-color: currentcolor }`,
  );
  const tree = (className: string) => (
    <View className={className}>
      <TextInput testID={testID} className="a" />
    </View>
  );

  render(tree("one"));
  expect(screen.getByTestId(testID).props.selectionColor).toBe("#111");

  screen.rerender(tree("two"));
  expect(screen.getByTestId(testID).props.selectionColor).toBe("#222");
});

test("a ::selection background's currentcolor stays off the element and its children", () => {
  registerCSS(
    `.a { color: #444444 } .a::selection { color: #111111; background-color: currentcolor } .child { border-color: currentcolor }`,
  );

  render(
    <View testID="parent" className="a">
      <View testID={testID} className="child" />
    </View>,
  );

  expect(screen.getByTestId("parent").props.style).toStrictEqual({
    color: "#444",
  });
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    borderColor: "#444",
  });
});

test.each([
  ["a ::selection background", "background"],
  ["a ::selection font size alone", "large"],
])("a text color can come and go next to %s", (_name, className) => {
  registerCSS(
    `.red { color: red } .background::selection { background-color: gray } .large::selection { font-size: 20px }`,
  );
  let mounts = 0;
  function Child() {
    useEffect(() => {
      mounts++;
    }, []);
    return null;
  }
  const tree = (classes: string) => (
    <View className={classes}>
      <Child />
    </View>
  );

  render(tree(className));
  screen.rerender(tree(`${className} red`));
  screen.rerender(tree(className));
  expect(mounts).toBe(1);
});

// An :active rule keeps the element off the cached className plan
describe.each([["cached"], ["uncached"]])(
  "what a pseudo-element declares stays off the element, %s",
  (path) => {
    const propsOf = (css: string, className: string) => {
      registerCSS(`${css} .active:active { opacity: 0.5 }`, {
        inlineVariables: false,
      });
      const classes = path === "cached" ? className : `${className} active`;

      render(
        <>
          {["first", "second"].map((id) => (
            <View key={id} testID={`${id}-parent`} className={classes}>
              <View testID={id} className="child" />
            </View>
          ))}
        </>,
      );

      return ["first", "second"].map((id) => ({
        element: screen.getByTestId(`${id}-parent`).props.style,
        child: screen.getByTestId(id).props.style,
      }));
    };

    test.each(["selection", "placeholder"])(
      "a ::%s custom property",
      (pseudoElement) => {
        for (const styles of propsOf(
          `.a::${pseudoElement} { --x: 9px } .a { width: var(--x, 1px) } .child { height: var(--x, 2px) }`,
          "a",
        )) {
          expect(styles.element).toStrictEqual({ width: 1 });
          expect(styles.child).toStrictEqual({ height: 2 });
        }
      },
    );

    test("a ::placeholder font size is neither the element's font size nor its em", () => {
      for (const styles of propsOf(
        `.small { font-size: 10px } .a::placeholder { font-size: 20px } .a { line-height: 1.5; letter-spacing: 2em }`,
        "small a",
      )) {
        expect(styles.element).toStrictEqual({
          fontSize: 10,
          lineHeight: 15,
          letterSpacing: 20,
        });
      }
    });

    test("a ::selection direction moves no edge on the element or its children", () => {
      // Left to right, start is left, so the later rule replaces the earlier one
      for (const styles of propsOf(
        `.a::selection { direction: rtl } .left { padding-left: 1px } .child { padding-left: 3px } .a { padding-inline-start: 2px } .child { padding-inline-start: 4px }`,
        "left a",
      )) {
        expect(styles.element).toStrictEqual({ paddingInlineStart: 2 });
        expect(styles.child).toStrictEqual({ paddingInlineStart: 4 });
      }
    });
  },
);

test.each([
  ["selection", "selectionColor"],
  ["placeholder", "placeholderTextColor"],
])(
  "a ::%s that declares a variable still inherits the element's others",
  (pseudoElement, prop) => {
    registerCSS(
      `.a { --x: red } .a::${pseudoElement} { --y: blue; color: var(--x) }`,
      { inlineVariables: false },
    );

    render(<TextInput testID={testID} className="a" />);

    expect(screen.getByTestId(testID).props[prop]).toBe("red");
  },
);

// CSS Color 4: currentcolor in a pseudo-element's color is its originating element's color
describe("currentcolor in a pseudo-element", () => {
  test.each([
    [
      "as ::selection's color is the originating element's color",
      `.a { color: #123456; } .a::selection { color: currentcolor; }`,
      { selectionColor: "#123456" },
    ],
    [
      "as ::placeholder's color is the originating element's color",
      `.a { color: #123456; } .a::placeholder { color: currentcolor; }`,
      { placeholderTextColor: "#123456" },
    ],
    [
      "inside color-mix(), as Tailwind's placeholder:text-current/50 writes it",
      `.a { color: #0000ff; } .a::placeholder { color: color-mix(in srgb, currentcolor 50%, transparent); }`,
      { placeholderTextColor: "rgba(0, 0, 255, 0.5)" },
    ],
  ])("%s", (_name, css, expected) => {
    registerCSS(css);

    render(<TextInput testID={testID} className="a" />);

    expect(screen.getByTestId(testID).props).toMatchObject(expected);
  });
});
