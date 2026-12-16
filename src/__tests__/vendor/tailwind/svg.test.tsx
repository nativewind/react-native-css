import { renderCurrentTest } from "./_tailwind";

describe("SVG - Fill", () => {
  test("fill-black", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { fill: "#000", style: {} },
    });
  });

  test("fill-none", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { fill: "transparent", style: {} },
    });
  });
});

describe("SVG - Stroke", () => {
  test("stroke-black", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { stroke: "#000", style: {} },
    });
  });

  test("stroke-none", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { stroke: "transparent", style: {} },
    });
  });
});

describe("SVG - Stroke Width", () => {
  test("stroke-1", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { strokeWidth: 1, style: {} },
    });
  });

  test("stroke-2", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: { strokeWidth: 2, style: {} },
    });
  });
});
