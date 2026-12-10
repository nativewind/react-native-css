import { resolve as resolvePath, win32 } from "node:path";

import { reactNativeCSS } from "../../vite";
import { createIsFromThisModule } from "../../vite/is-from-this-module";

type ResolveIdHook = (
  this: { resolve: jest.Mock },
  source: string,
  importer: string | undefined,
  options: Record<string, unknown>,
) => Promise<unknown>;

function setup() {
  const plugin = reactNativeCSS();
  const resolve = jest.fn().mockResolvedValue({ id: "/resolved/components" });
  const resolveId = plugin.resolveId as unknown as ResolveIdHook;

  const call = (source: string, importer?: string) =>
    resolveId.call({ resolve }, source, importer, {});

  return { plugin, resolve, call };
}

/** Inside this package, so `isFromThisModule` must skip it. */
const ownFile = resolvePath(
  "/app/node_modules/react-native-css/dist/module/components/View.js",
);
const appFile = resolvePath("/app/src/Button.tsx");

describe("vite resolver", () => {
  it("redirects react-native to react-native-css/components", async () => {
    const { resolve, call } = setup();

    await call("react-native", appFile);

    expect(resolve).toHaveBeenCalledWith(
      "react-native-css/components",
      appFile,
      expect.objectContaining({ skipSelf: true }),
    );
  });

  it("redirects react-native-web, which bundlers alias to before plugins run", async () => {
    const { resolve, call } = setup();

    await call("react-native-web", appFile);

    expect(resolve).toHaveBeenCalledWith(
      "react-native-css/components",
      appFile,
      expect.objectContaining({ skipSelf: true }),
    );
  });

  it("does not redirect imports from this module", async () => {
    const { resolve, call } = setup();

    // The components barrel re-exports react-native and each wrapper uses its
    // base component at module scope, so redirecting these would cycle.
    await expect(call("react-native", ownFile)).resolves.toBeNull();
    expect(resolve).not.toHaveBeenCalled();
  });

  it("does not redirect imports from this package's own source", async () => {
    const { resolve, call } = setup();

    const ownSource = resolvePath(__dirname, "../../components/View.tsx");

    await expect(call("react-native", ownSource)).resolves.toBeNull();
    expect(resolve).not.toHaveBeenCalled();
  });

  it("redirects an app inside a folder named react-native-css", async () => {
    const { resolve, call } = setup();

    const nestedApp = resolvePath("/work/react-native-css/app/src/App.tsx");

    await call("react-native", nestedApp);

    expect(resolve).toHaveBeenCalledWith(
      "react-native-css/components",
      nestedApp,
      expect.objectContaining({ skipSelf: true }),
    );
  });

  it("strips Vite's query suffix before checking the importer", async () => {
    const { resolve, call } = setup();

    await expect(
      call("react-native", `${ownFile}?v=abc123`),
    ).resolves.toBeNull();
    expect(resolve).not.toHaveBeenCalled();
  });

  it("ignores unrelated specifiers", async () => {
    const { resolve, call } = setup();

    for (const source of [
      "react",
      "react-native-svg",
      "react-native-web/dist/exports/View",
      "./View",
    ]) {
      await expect(call(source, appFile)).resolves.toBeNull();
    }

    expect(resolve).not.toHaveBeenCalled();
  });

  it("registers the same mapping for dependency pre-bundling", () => {
    const { plugin } = setup();

    const config = (
      plugin.config as unknown as () => {
        optimizeDeps: { esbuildOptions: { plugins: { name: string }[] } };
      }
    )();

    expect(config.optimizeDeps.esbuildOptions.plugins).toEqual([
      expect.objectContaining({ name: "react-native-css" }),
    ]);
  });

  it("registers the resolveId hook with Rolldown on Vite 8", async () => {
    const { plugin } = setup();

    // Vite 8's shim for esbuild plugins throws on `build.resolve`
    const config = (
      plugin.config as unknown as (this: unknown) => {
        optimizeDeps: {
          esbuildOptions?: unknown;
          rolldownOptions: { plugins: { name: string; resolveId: unknown }[] };
        };
      }
    ).call({ meta: { rolldownVersion: "1.0.0" } });

    expect(config.optimizeDeps.esbuildOptions).toBeUndefined();
    expect(config.optimizeDeps.rolldownOptions.plugins).toHaveLength(1);

    const rolldownResolveId = config.optimizeDeps.rolldownOptions.plugins[0]
      ?.resolveId as ResolveIdHook;
    const resolve = jest.fn().mockResolvedValue({ id: "/resolved/components" });

    await rolldownResolveId.call({ resolve }, "react-native", appFile, {});
    await rolldownResolveId.call({ resolve }, "react-native", ownFile, {});

    expect(resolve).toHaveBeenCalledTimes(1);
    expect(resolve).toHaveBeenCalledWith(
      "react-native-css/components",
      appFile,
      expect.objectContaining({ skipSelf: true }),
    );
  });
});

describe("vite resolver on Windows", () => {
  // Vite hands plugins forward-slash ids (C:/...) on Windows, while
  // path.resolve and esbuild use backslashes, so the guard must match both.
  const linked = createIsFromThisModule(
    "C:\\work\\react-native-css\\dist\\commonjs\\vite",
    win32,
    true,
  );
  const installed = createIsFromThisModule(
    "C:\\app\\node_modules\\react-native-css\\dist\\commonjs\\vite",
    win32,
    true,
  );

  it("skips this package's own files given Vite's forward-slash ids", () => {
    expect(
      linked("C:/work/react-native-css/dist/module/components/index.cjs"),
    ).toBe(true);
    expect(
      installed(
        "C:/app/node_modules/react-native-css/dist/module/components/index.cjs?v=abc123",
      ),
    ).toBe(true);
  });

  it("skips this package's own files given esbuild's backslash paths", () => {
    expect(
      linked("C:\\work\\react-native-css\\dist\\module\\components\\View.js"),
    ).toBe(true);
    expect(
      installed(
        "C:\\app\\node_modules\\react-native-css\\dist\\module\\components\\View.js",
      ),
    ).toBe(true);
  });

  it("ignores the drive letter's case", () => {
    expect(
      linked("c:/work/react-native-css/dist/module/components/index.cjs"),
    ).toBe(true);
  });

  it("still redirects app files", () => {
    expect(linked("C:/work/react-native-css/example/src/App.tsx")).toBe(false);
    expect(installed("C:/app/src/App.tsx")).toBe(false);
    expect(installed("C:\\app\\src\\App.tsx")).toBe(false);
  });
});
