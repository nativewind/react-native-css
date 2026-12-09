import type { ContainerRule, Declaration, Rotate, Rule } from "lightningcss";
import { compile } from "react-native-css/compiler";

import { unparseIndividualTransform } from "../../compiler/individual-transforms";

let mockSecondPassHook: ((rules: Rule[]) => void) | undefined;

jest.mock("../../compiler/lightningcss-loader", () => {
  const actual = jest.requireActual<
    typeof import("../../compiler/lightningcss-loader")
  >("../../compiler/lightningcss-loader");

  return {
    lightningcssLoader: () => {
      const loaded = actual.lightningcssLoader();
      let pass = 0;

      return {
        ...loaded,
        lightningcss: (options: Parameters<typeof loaded.lightningcss>[0]) => {
          pass++;
          const origVisitor = options.visitor;
          if (
            pass === 2 &&
            mockSecondPassHook &&
            origVisitor &&
            typeof origVisitor === "object" &&
            origVisitor.StyleSheetExit
          ) {
            const hook = mockSecondPassHook;
            return loaded.lightningcss({
              ...options,
              visitor: {
                ...origVisitor,
                StyleSheetExit(sheet) {
                  hook(sheet.rules);
                  return origVisitor.StyleSheetExit?.(sheet);
                },
              },
            });
          }

          return loaded.lightningcss(options);
        },
      };
    },
  };
});

beforeEach(() => {
  mockSecondPassHook = undefined;
});

test("unparseIndividualTransform preserves lightningcss 1.32+ rotate: none string AST", () => {
  const decl = {
    property: "rotate",
    value: "none",
  } as unknown as Declaration;

  expect(unparseIndividualTransform(decl)).toStrictEqual({
    property: "unparsed",
    value: {
      propertyId: { property: "rotate" },
      value: [{ type: "token", value: { type: "ident", value: "none" } }],
    },
  });
});

test("compile handles lightningcss 1.32+ rotate: none string AST in Pass 2", () => {
  mockSecondPassHook = (rules) => {
    for (const rule of rules) {
      if (rule.type !== "style") continue;
      for (const decl of rule.value.declarations?.declarations ?? []) {
        if (decl.property === "rotate") {
          (decl as { value: Rotate | "none" }).value = "none";
        }
      }
    }
  };

  expect(compile(".a { rotate: none; }").stylesheet()).toStrictEqual({
    s: [["a", [{ d: [[[{}, "rotateZ", "0deg"], "rotate"]], s: [1, 1] }]]],
  });
});

test("compile emits a name-only container query for lightningcss 1.31+ null-condition @container", () => {
  mockSecondPassHook = (rules) => {
    for (const rule of rules) {
      if (rule.type === "container") {
        (
          rule.value as Omit<ContainerRule, "condition"> & {
            condition: ContainerRule["condition"] | null;
          }
        ).condition = null;
      }
    }
  };

  const sheet = compile(`
    .before { color: blue; }
    @container card (min-width: 1px) {
      .a { color: red; }
    }
    .after { color: green; }
  `).stylesheet();

  expect(sheet).toStrictEqual({
    s: [
      [
        "before",
        [
          {
            d: [{ color: "#00f" }],
            s: [1, 1],
            v: [["__rn-css-color", "#00f"]],
          },
        ],
      ],
      [
        "a",
        [
          {
            cq: [{ n: "c:card" }],
            d: [{ color: "#f00" }],
            s: [3, 1],
            v: [["__rn-css-color", "#f00"]],
          },
        ],
      ],
      [
        "after",
        [
          {
            d: [{ color: "#008000" }],
            s: [4, 1],
            v: [["__rn-css-color", "#008000"]],
          },
        ],
      ],
    ],
  });
});

test("compile drops a @container rule with neither condition nor name", () => {
  mockSecondPassHook = (rules) => {
    for (const rule of rules) {
      if (rule.type === "container") {
        const container = rule.value as Omit<
          ContainerRule,
          "condition" | "name"
        > & {
          condition: ContainerRule["condition"] | null;
          name: string | null;
        };
        container.condition = null;
        container.name = null;
      }
    }
  };

  const sheet = compile(`
    .before { color: blue; }
    @container card (min-width: 1px) {
      .a { color: red; }
    }
    .after { color: green; }
  `).stylesheet();

  expect(sheet.s?.map(([name]) => name)).toStrictEqual(["before", "after"]);
});

test("compile handles lightningcss 1.32+ parsed mix-blend-mode declarations", () => {
  mockSecondPassHook = (rules) => {
    for (const rule of rules) {
      if (rule.type !== "style" || !rule.value.declarations?.declarations) {
        continue;
      }
      rule.value.declarations.declarations =
        rule.value.declarations.declarations.map((decl) => {
          if (
            decl.property === "custom" &&
            decl.value.name === "mix-blend-mode"
          ) {
            const first = decl.value.value[0];
            if (first?.type === "token" && first.value.type === "ident") {
              return {
                property: "mix-blend-mode",
                value: first.value.value,
              } as unknown as Declaration;
            }
          }
          return decl;
        });
    }
  };

  const supported = compile(
    ".a { mix-blend-mode: multiply; } .b { mix-blend-mode: plus-lighter; }",
  );
  expect(supported.warnings()).toStrictEqual({});
  expect(supported.stylesheet()).toStrictEqual({
    s: [
      ["a", [{ d: [{ mixBlendMode: "multiply" }], s: [1, 1] }]],
      ["b", [{ d: [{ mixBlendMode: "plus-lighter" }], s: [2, 1] }]],
    ],
  });

  const unsupported = compile(".a { mix-blend-mode: plus-darker; }");
  expect(unsupported.warnings()).toStrictEqual({
    values: { "mix-blend-mode": ["plus-darker"] },
  });
  expect(unsupported.stylesheet().s).toBeUndefined();
});

test("compile handles lightningcss 1.32+ unparsed mix-blend-mode declarations", () => {
  mockSecondPassHook = (rules) => {
    for (const rule of rules) {
      if (rule.type !== "style" || !rule.value.declarations?.declarations) {
        continue;
      }
      rule.value.declarations.declarations =
        rule.value.declarations.declarations.map((decl) => {
          if (
            decl.property === "custom" &&
            decl.value.name === "mix-blend-mode"
          ) {
            return {
              property: "unparsed",
              value: {
                propertyId: { property: "mix-blend-mode" },
                value: decl.value.value,
              },
            } as unknown as Declaration;
          }
          return decl;
        });
    }
  };

  const withVar = compile(".a { mix-blend-mode: var(--blend, screen); }", {
    inlineVariables: false,
  });
  expect(withVar.warnings()).toStrictEqual({});
  expect(withVar.stylesheet()).toStrictEqual({
    s: [
      [
        "a",
        [
          {
            d: [[[{}, "var", ["blend", "screen"], 1], "mixBlendMode", 1]],
            dv: 1,
            s: [1, 1],
          },
        ],
      ],
    ],
  });

  const withUnset = compile(".a { mix-blend-mode: unset; }");
  expect(withUnset.warnings()).toStrictEqual({});
  expect(withUnset.stylesheet()).toStrictEqual({
    s: [["a", [{ d: [["unset", "mixBlendMode"]], s: [1, 1] }]]],
  });

  const withUnsupported = compile(".a { mix-blend-mode: plus-darker; }");
  expect(withUnsupported.warnings()).toStrictEqual({
    values: { "mix-blend-mode": ["plus-darker"] },
  });
  expect(withUnsupported.stylesheet().s).toBeUndefined();
});
