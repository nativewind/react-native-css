import { compile } from "react-native-css/compiler";

interface VisitorCall {
  pass: number;
  visitor: string;
  returned: unknown;
}

const calls: VisitorCall[] = [];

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
          const currentPass = pass;
          const visitor = Object.fromEntries(
            Object.entries(options.visitor ?? {}).map(([name, visit]) => [
              name,
              typeof visit === "function"
                ? (...args: unknown[]) => {
                    const returned: unknown = (
                      visit as (...visitArgs: unknown[]) => unknown
                    )(...args);
                    calls.push({ pass: currentPass, visitor: name, returned });
                    return returned;
                  }
                : visit,
            ]),
          );

          return loaded.lightningcss({ ...options, visitor });
        },
      };
    },
  };
});

beforeEach(() => {
  calls.length = 0;
});

test("the second pass hands lightningcss nothing back", () => {
  compile(`
.a { color: var(--color); width: 10px; }
@media (min-width: 640px) { .b { color: red; } }
`);

  const secondPass = calls.filter((call) => call.pass === 2);

  expect(secondPass.map((call) => call.visitor)).toContain("StyleSheetExit");
  expect(secondPass.filter((call) => call.returned !== undefined)).toEqual([]);
});

test("the first pass hands back only the lengths it converts", () => {
  compile(`.a { width: 10px; height: 2rem; }`);

  const lengths = calls.filter(
    (call) => call.pass === 1 && call.visitor === "Length",
  );

  expect(lengths.map((call) => call.returned)).toEqual([
    undefined,
    { unit: "px", value: 28 },
  ]);
});

function containsNull(value: unknown): boolean {
  if (value === null) return true;
  if (Array.isArray(value)) return value.some(containsNull);
  if (value && typeof value === "object") {
    return Object.values(value).some(containsNull);
  }
  return false;
}

function containsUnsafeF32Node(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsUnsafeF32Node);
  if (!value || typeof value !== "object") return false;

  const record = value as Record<string, unknown>;
  const type = record.type;
  if (
    type === "length" ||
    type === "angle" ||
    type === "time" ||
    type === "resolution"
  ) {
    const inner = record.value as { value?: unknown } | undefined;
    if (
      typeof inner?.value === "number" &&
      ((Number.isInteger(inner.value) &&
        (inner.value < -32768 || inner.value > 65535)) ||
        !Number.isFinite(inner.value))
    ) {
      return true;
    }
  }

  return Object.values(record).some(containsUnsafeF32Node);
}

test("the first pass never hands a StyleSheet back, with or without variable inlining", () => {
  const css = `
:root { --a: 10px; }
.a { width: var(--a); border-style: var(--tw-border-style); border-radius: calc(infinity * 1px); }
`;

  compile(css);
  compile(css, { inlineVariables: false });

  const sheetCalls = calls.filter(
    (call) =>
      call.pass === 1 &&
      (call.visitor === "StyleSheet" || call.visitor === "StyleSheetExit"),
  );

  expect(sheetCalls.length).toBeGreaterThan(0);
  expect(sheetCalls.filter((call) => call.returned !== undefined)).toEqual([]);
});

test("the first pass hands nothing back for untouched declarations", () => {
  compile(`
@layer { .border { border-style: var(--tw-border-style); } }
.rounded-full { border-radius: calc(infinity * 1px); width: 99999px; }
`);

  const firstPassReturned = calls.filter(
    (call) => call.pass === 1 && call.returned !== undefined,
  );

  expect(firstPassReturned).toEqual([]);
});

test("declarations returned by the first pass contain no null Option fields", () => {
  compile(`
:root { --a: 10px; --b: var(--missing); }
.mixed {
  margin: var(--a) var(--unknown);
  padding: var(--a) env(safe-area-inset-top);
  border-width: var(--unknown, var(--a));
  top: var(--b);
}
`);

  const returnedDecls = calls
    .filter(
      (call) =>
        call.pass === 1 &&
        call.visitor === "Declaration" &&
        call.returned !== undefined,
    )
    .map((call) => call.returned);

  expect(returnedDecls.length).toBeGreaterThan(0);
  expect(returnedDecls.some(containsNull)).toBe(false);
});

test("declarations returned by the first pass rewrite out-of-range integer dimensions as raw dimension tokens", () => {
  const sheet = compile(`
:root { --big: 99999px; --neg: -99999px; --rem-big: 70000rem; }
.vars { border-radius: var(--big); margin-left: var(--neg); width: var(--rem-big); }
.transforms { translate: 99999px 0px; rotate: 0 0 1 99999deg; }
`).stylesheet();

  const returnedDecls = calls
    .filter(
      (call) =>
        call.pass === 1 &&
        call.visitor === "Declaration" &&
        call.returned !== undefined,
    )
    .map((call) => call.returned);

  expect(returnedDecls.length).toBeGreaterThan(0);
  expect(returnedDecls.some(containsUnsafeF32Node)).toBe(false);

  const varsRule = sheet.s?.find(([name]) => name === "vars")?.[1]?.[0];
  expect(varsRule?.d).toContainEqual({
    borderRadius: 99999,
    marginLeft: -99999,
    width: 980000,
  });
});

test("same-block variable folding stays scoped to its keyframe block", () => {
  const sheet = compile(`
@keyframes grow {
  from { --x: 10px; width: var(--x); }
  to { height: var(--x); }
}
`).stylesheet();

  const fromDecls = sheet.k?.[0]?.[1]?.find(([key]) => key === "from")?.[1];
  const toDecls = sheet.k?.[0]?.[1]?.find(([key]) => key === "to")?.[1];

  expect(fromDecls).toContainEqual(expect.objectContaining({ width: 10 }));
  expect(toDecls).toContainEqual([[{}, "var", "x", 1], "height"]);
});
