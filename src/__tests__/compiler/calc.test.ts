import { compile } from "react-native-css/compiler";

function declarations(declaration: string) {
  return compile(`.my-class { ${declaration}; }`).stylesheet().s?.[0]?.[1]?.[0]
    ?.d;
}

test.each([
  ["rotate(0.25turn)", "90deg"],
  ["rotate(100grad)", "90deg"],
  ["rotate(calc(0.25turn * -1))", "-90deg"],
])("converts an angle React Native can't read: %s", (value, rotate) => {
  expect(declarations(`transform: ${value}`)).toStrictEqual([
    [[{}, "transform", [[{}, "rotate", rotate]]], "transform"],
  ]);
});

test("keeps a time in calc() for the runtime", () => {
  expect(
    declarations("transition-duration: calc(var(--i) * 100ms)"),
  ).toStrictEqual([
    [
      [{}, "calc", [[{}, "var", "i", 1], "*", [{}, "time", 100]]],
      "transitionDuration",
      1,
    ],
  ]);
});
