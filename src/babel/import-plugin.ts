import { basename, dirname, resolve, sep } from "path";

import { type PluginObj } from "@babel/core";
import type { Statement } from "@babel/types";

import {
  getInteropRequireDefaultSource,
  type BabelTypes,
  type PluginState,
} from "./helpers";
import {
  handleReactNativeIdentifierRequire,
  handleReactNativeImport,
  handleReactNativeObjectPatternRequire,
} from "./react-native";
import {
  handleReactNativeWebIdentifierRequire,
  handleReactNativeWebImport,
  handleReactNativeWebInteropRequireDefault,
  handleReactNativeWebObjectPatternRequire,
} from "./react-native-web";

export default function ({
  types: t,
}: {
  types: BabelTypes;
}): PluginObj<PluginState> {
  const processed = new WeakSet<Statement>();

  const packageRoot = resolve(
    __dirname,
    basename(dirname(__dirname)) === "src" ? "../.." : "../../..",
  );
  const thisModuleDist = resolve(packageRoot, "dist") + sep;
  const thisModuleSrc = resolve(packageRoot, "src") + sep;

  function isFromThisModule(filename: string): boolean {
    return (
      filename.startsWith(thisModuleDist) || filename.startsWith(thisModuleSrc)
    );
  }

  // react-native-web's own files keep their imports. Our components import
  // `react-native`, which is react-native-web on web, so rewriting its
  // internal imports to our components creates an import cycle (#380).
  function isFromReactNativeWeb(filename: string): boolean {
    return /(?:^|[\\/])react-native-web[\\/]dist[\\/]/.test(filename);
  }

  return {
    name: "Rewrite react-native to react-native-css",
    visitor: {
      ImportDeclaration(path, state): void {
        const { filename } = state;

        if (
          filename === undefined ||
          processed.has(path.node) ||
          isFromThisModule(filename) ||
          isFromReactNativeWeb(filename)
        ) {
          return;
        }

        const statements =
          handleReactNativeImport(path.node, t, filename) ??
          handleReactNativeWebImport(path.node, t, filename);

        if (!statements) {
          return;
        }

        for (const statement of statements) {
          processed.add(statement);
        }

        path.replaceWithMultiple(statements);
      },
      VariableDeclaration(path, state): void {
        const { filename } = state;

        if (
          filename === undefined ||
          processed.has(path.node) ||
          isFromThisModule(filename) ||
          isFromReactNativeWeb(filename)
        ) {
          return;
        }

        const firstDeclaration = path.node.declarations.at(0);

        // We only handle single variable declarations for now.
        if (path.node.declarations.length > 1) {
          return;
        }

        // Skip declarations that are not initialized. eg `let x;`
        if (!firstDeclaration?.init) {
          return;
        }

        const { id, init } = firstDeclaration;

        // We only handle `const <id> = <init>()`
        if (!t.isCallExpression(init)) {
          return;
        }

        // We only handle `const id = <init>() OR const { <id> } = <init>()`
        if (!(t.isIdentifier(id) || t.isObjectPattern(id))) {
          return;
        }

        // A local function called require is not the module loader.
        if (path.scope.getBinding("require")) {
          return;
        }

        const initArg = init.arguments.at(0);

        if (!initArg) {
          return;
        }

        let statements: Statement[] | undefined;

        // `const <id> = require(<source>);`
        if (
          t.isIdentifier(id) &&
          t.isIdentifier(init.callee, { name: "require" }) &&
          t.isStringLiteral(initArg)
        ) {
          statements =
            handleReactNativeIdentifierRequire(
              path,
              t,
              id.name,
              initArg.value,
              filename,
            ) ??
            handleReactNativeWebIdentifierRequire(
              path,
              t,
              id.name,
              initArg.value,
              filename,
            );
        } else if (
          t.isObjectPattern(id) &&
          t.isIdentifier(init.callee, { name: "require" }) &&
          t.isStringLiteral(initArg)
        ) {
          statements =
            handleReactNativeObjectPatternRequire(
              path,
              t,
              id,
              initArg.value,
              filename,
            ) ??
            handleReactNativeWebObjectPatternRequire(
              path,
              t,
              id,
              initArg.value,
              filename,
            );
        } else if (
          t.isIdentifier(id) &&
          t.isIdentifier(init.callee, { name: "_interopRequireDefault" })
        ) {
          // `const <id> = _interopRequireDefault(require(<source>));`
          const source = getInteropRequireDefaultSource(init, t);
          if (!source) {
            return;
          }
          statements = handleReactNativeWebInteropRequireDefault(
            path,
            t,
            id.name,
            init,
            source,
            filename,
          );
        }

        if (!statements) {
          return;
        }

        for (const statement of statements) {
          processed.add(statement);
        }

        path.replaceWithMultiple(statements);
      },
    },
  };
}
