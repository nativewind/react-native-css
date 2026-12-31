import { render, screen } from "@testing-library/react-native";
import { compile } from "react-native-css/compiler";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";

test.each(["visible", "hidden", "scroll"] as const)(
  "supports overflow: %s",
  (value) => {
    const compiled = registerCSS(`.a { overflow: ${value}; }`);
    render(<View testID={testID} className="a" />);

    expect(compiled.warnings()).toStrictEqual({});
    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      overflow: value,
    });
  },
);

test.each(["auto", "clip"] as const)(
  "warns and drops unsupported overflow: %s",
  (value) => {
    const compiled = compile(`.a { opacity: 0.5; overflow: ${value}; }`);

    expect(compiled.warnings()).toStrictEqual({
      values: { overflow: [value] },
    });
    expect(compiled.stylesheet().s).toStrictEqual([
      ["a", [{ d: [{ opacity: 0.5 }], s: [1, 1] }]],
    ]);
  },
);

test("inlines CSS variable resolving to overflow: scroll", () => {
  const compiled = registerCSS(
    `:root { --ov: scroll; } .a { overflow: var(--ov); }`,
  );
  render(<View testID={testID} className="a" />);

  expect(compiled.warnings()).toStrictEqual({});
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    overflow: "scroll",
  });
});

test("warns and drops when an inlined CSS variable resolves to an unsupported overflow value", () => {
  const compiled = compile(`:root { --ov: auto; } .a { overflow: var(--ov); }`);

  expect(compiled.warnings()).toStrictEqual({
    values: { overflow: ["auto"] },
  });
  expect(compiled.stylesheet().s).toBeUndefined();
});
