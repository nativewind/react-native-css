import nodePath from "node:path";

type PathModule = Pick<typeof nodePath, "basename" | "dirname" | "resolve">;

/**
 * Builds the guard that serves the same purpose as `isFromThisModule` in the
 * Metro resolvers and the babel plugin: `react-native-css/components`
 * re-exports `react-native`, and each wrapper uses its base component at module
 * scope, so redirecting our own imports would create an initialization cycle.
 *
 * Like the babel plugin, this anchors on this package's `dist` and `src`
 * folders, from both the built output and `src`. Any other installed copy is
 * matched by its `node_modules` path. A bare `/react-native-css/` substring
 * would also match an app inside a folder of that name (this repo's example,
 * or a monorepo), and silently drop every className there.
 *
 * Paths are compared with forward slashes. Vite hands plugins ids like
 * `C:/app/...` even on Windows, while `path.resolve` and esbuild use
 * backslashes there, so both sides are normalized. Windows paths are also
 * compared case-insensitively, since a drive letter can arrive in either case.
 *
 * Vite also appends query suffixes to ids (`?v=`, `?import`), so strip those
 * before comparing.
 */
export function createIsFromThisModule(
  dirname: string,
  path: PathModule = nodePath,
  windows = process.platform === "win32",
) {
  const normalize = (filename: string) => {
    const posix = filename.replaceAll("\\", "/");
    return windows ? posix.toLowerCase() : posix;
  };

  const packageRoot = path.resolve(
    dirname,
    path.basename(path.dirname(dirname)) === "src" ? "../.." : "../../..",
  );
  const thisModuleDist = `${normalize(path.resolve(packageRoot, "dist"))}/`;
  const thisModuleSrc = `${normalize(path.resolve(packageRoot, "src"))}/`;
  const installedCopy = normalize("/node_modules/react-native-css/");

  return function isFromThisModule(importer: string | undefined): boolean {
    if (!importer) {
      return false;
    }

    const filename = normalize(importer.split("?")[0] ?? importer);

    return (
      filename.startsWith(thisModuleDist) ||
      filename.startsWith(thisModuleSrc) ||
      filename.includes(installedCopy)
    );
  };
}
