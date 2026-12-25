import { renderSimple } from "./_tailwind";

const styleOf = async (className: string) => {
  const { props } = await renderSimple({ className });
  return props.style as Record<string, unknown>;
};

// `min-[1px]:` always matches, and as a variant it comes after every plain utility
test.each<[string, Record<string, unknown>]>([
  ["pl-4 min-[1px]:px-0", { paddingHorizontal: 0 }],
  ["ps-4 min-[1px]:px-0", { paddingHorizontal: 0 }],
  ["px-4 min-[1px]:p-0", { padding: 0 }],
  ["pt-4 pl-4 min-[1px]:py-0", { paddingLeft: 14, paddingVertical: 0 }],
  ["mb-4 min-[1px]:my-1", { marginBlock: 3.5 }],
  ["left-4 min-[1px]:inset-x-0", { insetInline: 0 }],
  ["top-4 min-[1px]:inset-0", { inset: 0 }],
  ["ps-4 min-[1px]:pl-0", { paddingLeft: 0 }],
  ["rounded-t-lg min-[1px]:rounded-none", { borderRadius: 0 }],
  ["gap-x-4 min-[1px]:gap-0", { gap: 0 }],
  ["pl-4 px-0!", { paddingHorizontal: 0 }],
  // A side still refines an axis that comes before it
  ["px-4 pl-0", { paddingHorizontal: 14, paddingLeft: 0 }],
])("%s", async (className, expected) => {
  expect(await styleOf(className)).toStrictEqual(expected);
});

test("border-x-2 min-[1px]:border-l-0", async () => {
  const style = await styleOf("border-x-2 min-[1px]:border-l-0");
  expect(style.borderLeftWidth).toBe(0);
  expect(style.borderEndWidth).toBe(2);
  expect(style).not.toHaveProperty("borderStartWidth");
});
