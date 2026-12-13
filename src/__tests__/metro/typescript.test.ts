import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";

import { setupTypeScript } from "../../metro/typescript";

// A monorepo whose app has its own tsconfig; Metro is started from the workspace root.
describe("setupTypeScript", () => {
  let root: string;
  let app: string;
  let cwd: jest.SpyInstance;
  let log: jest.SpyInstance;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "rncss-ts-"));
    app = join(root, "apps", "mobile");
    mkdirSync(app, { recursive: true });
    const tsconfig = JSON.stringify({ include: ["**/*"] });
    writeFileSync(join(root, "tsconfig.json"), tsconfig);
    writeFileSync(join(app, "tsconfig.json"), tsconfig);
    cwd = jest.spyOn(process, "cwd").mockReturnValue(root);
    log = jest.spyOn(console, "log").mockReturnValue(undefined);
  });

  afterEach(() => {
    cwd.mockRestore();
    log.mockRestore();
    rmSync(root, { recursive: true, force: true });
  });

  it("writes the env file and tsconfig entry under the given project root", () => {
    const rootConfig = readFileSync(join(root, "tsconfig.json"), "utf-8");

    setupTypeScript(undefined, undefined, app);

    expect(existsSync(join(app, "react-native-css-env.d.ts"))).toBe(true);
    expect(existsSync(join(root, "react-native-css-env.d.ts"))).toBe(false);
    expect(readFileSync(join(root, "tsconfig.json"), "utf-8")).toBe(rootConfig);
  });

  // Nx points projectRoot at the workspace root for SDK 53/54 apps that use the
  // hoisted Expo, while it starts Expo from the app folder.
  it("keeps the working directory when it is inside the project root", () => {
    cwd.mockReturnValue(app);
    const rootConfig = readFileSync(join(root, "tsconfig.json"), "utf-8");

    setupTypeScript(undefined, undefined, root);

    expect(existsSync(join(app, "react-native-css-env.d.ts"))).toBe(true);
    expect(existsSync(join(root, "react-native-css-env.d.ts"))).toBe(false);
    expect(readFileSync(join(root, "tsconfig.json"), "utf-8")).toBe(rootConfig);
  });
});
