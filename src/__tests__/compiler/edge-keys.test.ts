import { compile } from "react-native-css/compiler";
import { Specificity } from "react-native-css/utilities";

const specificityOf = (css: string, index = 0) =>
  compile(css).stylesheet().s?.[0]?.[1][index]?.s ?? [];

test("a rule that sets no edge keeps its specificity as it was", () => {
  expect(specificityOf(".a { color: red }")).toStrictEqual([1, 1]);
});

test("a wider key overrides the kinds of key a narrower one writes", () => {
  const narrow = specificityOf(".a { padding-left: 1px }");
  const wide = specificityOf(".a { padding-inline: 1px }");
  const otherAxis = specificityOf(".a { padding-block: 1px }");
  const otherProperty = specificityOf(".a { margin: 1px }");
  const writes = narrow[Specificity.EdgeWrites] ?? 0;

  expect(writes & (wide[Specificity.EdgeOverrides] ?? 0)).not.toBe(0);
  expect(writes & (otherAxis[Specificity.EdgeOverrides] ?? 0)).toBe(0);
  expect(writes & (otherProperty[Specificity.EdgeOverrides] ?? 0)).toBe(0);
  // Sides next to each other are no conflict, so they stay off the slower path
  expect(writes & (narrow[Specificity.EdgeOverrides] ?? 0)).toBe(0);
});

test("each half of a light-dark() border is marked for its own declarations", () => {
  const css =
    ".a { border-left-width: 1px; border-left-color: light-dark(red, blue) }";
  const [light, dark] = [specificityOf(css, 0), specificityOf(css, 1)];

  expect(light).toHaveLength(7);
  expect(dark).toHaveLength(7);
  expect(dark[Specificity.EdgeWrites]).not.toBe(light[Specificity.EdgeWrites]);
});
