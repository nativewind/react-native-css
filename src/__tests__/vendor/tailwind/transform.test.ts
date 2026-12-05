import { renderCurrentTest, renderSimple } from "./_tailwind";

describe("Transforms - backface-visibility", () => {
  test("backface-visible", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          backfaceVisibility: "visible",
        },
      },
    });
  });
  test("backface-hidden", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          backfaceVisibility: "hidden",
        },
      },
    });
  });
});

describe("Transforms - Scale", () => {
  test("scale-0", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ scaleX: 0 }, { scaleY: 0 }],
        },
      },
    });
  });
  test("scale-x-50", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ scaleX: 0.5 }, { scaleY: 1 }],
        },
      },
    });
  });
  test("scale-y-50", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ scaleX: 1 }, { scaleY: 0.5 }],
        },
      },
    });
  });
  test("scale-50", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ scaleX: 0.5 }, { scaleY: 0.5 }],
        },
      },
    });
  });
});

describe("Transforms - Rotate", () => {
  test("rotate-0", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ rotateZ: "0deg" }],
        },
      },
    });
  });
  test("rotate-180", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ rotateZ: "180deg" }],
        },
      },
    });
  });
  test("rotate-[30deg]", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ rotateZ: "30deg" }],
        },
      },
    });
  });
});

describe("Transforms - Translate", () => {
  test("translate-x-0", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ translateX: 0 }, { translateY: 0 }],
        },
      },
    });
  });
  test("translate-y-0", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ translateX: 0 }, { translateY: 0 }],
        },
      },
    });
  });
  test("translate-x-px", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ translateX: 1 }, { translateY: 0 }],
        },
      },
    });
  });
  test("translate-y-px", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ translateX: 0 }, { translateY: 1 }],
        },
      },
    });
  });
  test("translate-x-1", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ translateX: 3.5 }, { translateY: 0 }],
        },
      },
    });
  });
  test("translate-y-1", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ translateX: 0 }, { translateY: 3.5 }],
        },
      },
    });
  });
});

describe("Transforms - Translate (%)", () => {
  test("translate-x-1/2", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: { transform: [{ translateX: "50%" }, { translateY: 0 }] },
      },
    });
  });

  test("translate-y-1/2", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ translateX: 0 }, { translateY: "50%" }],
        },
      },
    });
  });
  test("translate-x-full", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ translateX: "100%" }, { translateY: 0 }],
        },
      },
    });
  });
  test("translate-y-full", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ translateX: 0 }, { translateY: "100%" }],
        },
      },
    });
  });
});

describe("Transforms - Skew", () => {
  test("skew-x-0", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ skewX: "0deg" }],
        },
      },
    });
  });
  test("skew-y-0", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ skewY: "0deg" }],
        },
      },
    });
  });
  test("skew-x-1", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ skewX: "1deg" }],
        },
      },
    });
  });
  test("skew-y-1", async () => {
    expect(await renderCurrentTest()).toStrictEqual({
      props: {
        style: {
          transform: [{ skewY: "1deg" }],
        },
      },
    });
  });
});

describe("Transforms - Mixed", () => {
  test("rotate-90 skew-y-1 translate-x-1", async () => {
    expect(
      await renderSimple({
        className: "rotate-90 skew-y-1 translate-x-1",
      }),
    ).toStrictEqual({
      props: {
        style: {
          // css-transforms-2 §6: translate, then rotate, then the transform list
          transform: [
            { translateX: 3.5 },
            { translateY: 0 },
            { rotateZ: "90deg" },
            { skewY: "1deg" },
          ],
        },
      },
    });
  });

  describe("Transforms - Transform Origin", () => {
    test("origin-center", async () => {
      expect(await renderCurrentTest()).toStrictEqual({
        props: {
          style: {
            transformOrigin: ["50%", "50%", 0],
          },
        },
      });
    });
    test("origin-top", async () => {
      expect(await renderCurrentTest()).toStrictEqual({
        props: {
          style: {
            transformOrigin: ["50%", 0, 0],
          },
        },
      });
    });
    test("origin-top-right", async () => {
      expect(await renderCurrentTest()).toStrictEqual({
        props: {
          style: {
            transformOrigin: ["100%", 0, 0],
          },
        },
      });
    });
    test("origin-right", async () => {
      expect(await renderCurrentTest()).toStrictEqual({
        props: {
          style: {
            transformOrigin: ["100%", "50%", 0],
          },
        },
      });
    });
    test("origin-bottom-right", async () => {
      expect(await renderCurrentTest()).toStrictEqual({
        props: {
          style: {
            transformOrigin: ["100%", "100%", 0],
          },
        },
      });
    });
    test("origin-bottom", async () => {
      expect(await renderCurrentTest()).toStrictEqual({
        props: {
          style: {
            transformOrigin: ["50%", "100%", 0],
          },
        },
      });
    });
    test("origin-bottom-left", async () => {
      expect(await renderCurrentTest()).toStrictEqual({
        props: {
          style: {
            transformOrigin: [0, "100%", 0],
          },
        },
      });
    });
    test("origin-left", async () => {
      expect(await renderCurrentTest()).toStrictEqual({
        props: {
          style: {
            transformOrigin: [0, "50%", 0],
          },
        },
      });
    });
    test("origin-top-left", async () => {
      expect(await renderCurrentTest()).toStrictEqual({
        props: {
          style: {
            transformOrigin: [0, 0, 0],
          },
        },
      });
    });
    test("origin-[25%_10px]", async () => {
      expect(await renderCurrentTest()).toStrictEqual({
        props: {
          style: {
            transformOrigin: ["25%", 10, 0],
          },
        },
      });
    });
    test("origin-[calc(100%-1px)_0]", async () => {
      expect(await renderCurrentTest()).toStrictEqual({
        props: {},
        warnings: { values: { "transform-origin": "calc()" } },
      });
    });
    test("origin-(--my-origin)", async () => {
      expect(await renderCurrentTest()).toStrictEqual({
        props: {},
        warnings: { properties: ["transform-origin"] },
      });
    });
  });
});
