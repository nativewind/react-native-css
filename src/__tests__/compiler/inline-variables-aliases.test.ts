import { compile } from "react-native-css/compiler";

test("a chain of aliases declared by two rules is checked once per variable", () => {
  const chain = Array.from(
    { length: 200 },
    (_, i) => `--v${i}: var(--v${i + 1});`,
  ).join(" ");

  // Checking each declaration's target again would take 2^200 steps
  expect(() =>
    compile(`.a { ${chain} } .b { ${chain} } .c { width: var(--v0, 10px); }`),
  ).not.toThrow();
});
