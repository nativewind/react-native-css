import { compileWithAutoDebug } from "react-native-css/jest";
import { Specificity } from "react-native-css/utilities";

// prettier-ignore
const tests = [
  ["-rn-ripple-color: black;", [{ d: [["black", ["android_ripple", "color"]]], s: [1, 1] }]],
  ["-rn-ripple-style: borderless;", [{ d: [[true, ["android_ripple", "borderless"]]], s: [1, 1] }]],
  ["-rn-ripple-radius: 10;", [{ d: [[10, ["android_ripple", "radius"]]], s: [1, 1] }]],
  ["-rn-ripple-layer: foreground;", [{ d: [[true, ["android_ripple", "foreground"]]], s: [1, 1] }]],
  ["caret-color: black", [{ d: [["#000", ["cursorColor"]]], s: [1, 1] }]],
  ["fill: black;", [{ d: [["#000", ["fill"]]], s: [1, 1] }]],
  ["rotate: 3deg;", [{ d: [[[{}, "rotateZ", "3deg"], "rotate"]], s: [1, 1] }]],
  ["rotate: x 3deg;", [{ d: [[[{}, "rotateX", "3deg"], "rotate"]], s: [1, 1] }]],
  ["rotate: none;", [{ d: [[[{}, "rotateZ", "0deg"], "rotate"]], s: [1, 1] }]],
  ["stroke-width: 1px;", [{ d: [[1, ["strokeWidth"]]], s: [1, 1] }]],
  ["stroke: black;", [{ d: [["#000", ["stroke"]]], s: [1, 1] }]],
  ["background-color: rgb(255 0 0 / var(--a));", [{ d: [[[{}, "rgba", [[255], [0], [0], [[{}, "var", "a", 1]]]], "backgroundColor", 1]], dv: 1, s: [1, 1] }]],
  ["background-color: rgb(100% 0% 0% / var(--a));", [{ d: [[[{}, "rgba", [[255], [0], [0], [[{}, "var", "a", 1]]]], "backgroundColor", 1]], dv: 1, s: [1, 1] }]],
  ["background-color: rgb(50% 25% 10% / var(--a));", [{ d: [[[{}, "rgba", [[128], [64], [26], [[{}, "var", "a", 1]]]], "backgroundColor", 1]], dv: 1, s: [1, 1] }]],
  ["background-color: hsl(0 84.2% 60.2% / var(--a));", [{ d: [[[{}, "rgba", [[239], [68], [68], [[{}, "var", "a", 1]]]], "backgroundColor", 1]], dv: 1, s: [1, 1] }]],
  ["background-color: hsl(120 100% 50% / var(--a));", [{ d: [[[{}, "rgba", [[0], [255], [0], [[{}, "var", "a", 1]]]], "backgroundColor", 1]], dv: 1, s: [1, 1] }]],
  ["background-color: hsl(-600 100% 50% / var(--a));", [{ d: [[[{}, "rgba", [[0], [255], [0], [[{}, "var", "a", 1]]]], "backgroundColor", 1]], dv: 1, s: [1, 1] }]],
  ["background-color: hsl(1e7 100% 50% / var(--a));", [{ d: [[[{}, "rgba", [[170], [0], [255], [[{}, "var", "a", 1]]]], "backgroundColor", 1]], dv: 1, s: [1, 1] }]],
  ["padding-top: env(safe-area-inset-top, 10px);", [{ d: [[[{}, "var", ["react-native-css-safe-area-inset-top", 10], 1], "paddingTop", 1]], dv: 1, s: [1, 1] }]],
  ["padding-top: env(safe-area-inset-top, 0px);", [{ d: [[[{}, "var", ["react-native-css-safe-area-inset-top", 0], 1], "paddingTop", 1]], dv: 1, s: [1, 1] }]],
  ["padding-top: env(safe-area-inset-top, 0);", [{ d: [[[{}, "var", ["react-native-css-safe-area-inset-top", 0], 1], "paddingTop", 1]], dv: 1, s: [1, 1] }]],
  ["padding-top: calc(env(safe-area-inset-top, 0px) + 16px);", [{ d: [[[{}, "calc", [[{}, "var", ["react-native-css-safe-area-inset-top", 0], 1], "+", 16]], "paddingTop", 1]], dv: 1, s: [1, 1] }]],
] as const;

test.each(tests)("declarations for %s", (declarations, expected) => {
  const compiled = compileWithAutoDebug(`.my-class { ${declarations} }`);

  const stylesheet = compiled.stylesheet();

  const myClassDeclarations = stylesheet.s?.find(
    (rule) => rule[0] === "my-class",
  )?.[1];

  if (!myClassDeclarations) {
    throw new Error("No rule found for .my-class");
  }

  expect(
    myClassDeclarations.map((rule) => {
      // These rules only have an order and a class name; the rest is the edge masks
      const { Important, EdgeWrites } = Specificity;
      expect(rule.s.slice(Important, EdgeWrites).some(Boolean)).toBe(false);
      return { ...rule, s: rule.s.slice(0, Important) };
    }),
  ).toStrictEqual(expected);
});
