import { unstable_transformerPath } from "@expo/metro-config";
import { matchCssModule } from "@expo/metro-config/build/transform-worker/css-modules";
import { transformPostCssModule } from "@expo/metro-config/build/transform-worker/postcss";
import {
  compileSass,
  matchSass,
} from "@expo/metro-config/build/transform-worker/sass";
import type {
  JsTransformerConfig,
  JsTransformOptions,
} from "metro-transform-worker";

import { compile, type CompilerOptions } from "../compiler";
import type { GlobalClassNamePolyfill } from "./index";
import { getNativeInjectionCode } from "./injection-code";
import { reportCompilerWarnings, type WarningLevel } from "./warnings";

type TransformResponse = Awaited<
  ReturnType<typeof import("metro-transform-worker").transform>
>;

const worker =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require(unstable_transformerPath) as typeof import("metro-transform-worker");

/** The stylesheet after the project's PostCSS and Sass, never Expo's web build of it, which lightningcss lowers for the project's browsers. */
async function preprocessStylesheet(
  projectRoot: string,
  filePath: string,
  source: string,
): Promise<string> {
  const { src } = await transformPostCssModule(projectRoot, {
    src: source,
    filename: filePath,
  });

  const syntax = matchSass(filePath);
  if (!syntax) {
    return src;
  }

  return compileSass(projectRoot, { filename: filePath, src }, { syntax }).src;
}

export async function transform(
  config: JsTransformerConfig & {
    reactNativeCSS?:
      | (CompilerOptions & {
          warnings?: WarningLevel | undefined;
          globalClassNamePolyfill?: GlobalClassNamePolyfill | undefined;
        })
      | undefined;
  },
  projectRoot: string,
  filePath: string,
  data: Buffer,
  options: JsTransformOptions,
): Promise<TransformResponse> {
  const isCss = options.type !== "asset" && /\.(s?css|sass)$/.test(filePath);

  if (options.platform === "web" || !isCss) {
    return worker.transform(config, projectRoot, filePath, data, options);
  }

  let css: string;
  if (matchCssModule(filePath)) {
    // CSS modules aren't supported on native. Expo's web build scopes their class names, so their
    // rules can't match a native className, rather than becoming global classes.
    const cssFile = (await worker.transform(
      config,
      projectRoot,
      filePath,
      data,
      { ...options, platform: "web" },
    )) as TransformResponse & {
      output: [{ data: { css: { code: Buffer } } }];
    };
    css = cssFile.output[0].data.css.code.toString();
  } else {
    css = await preprocessStylesheet(
      projectRoot,
      filePath,
      data.toString("utf8"),
    );
  }

  const { warnings: warningLevel, ...compilerOptions } =
    config.reactNativeCSS ?? {};

  const compiled = compile(css, {
    ...compilerOptions,
    filename: filePath,
    projectRoot: projectRoot,
  });

  const productionJS = compiled.stylesheet();

  // Nothing downstream of the transformer sees the compile result, so this is the one place a build can report it
  reportCompilerWarnings(compiled.warnings(), {
    filename: filePath,
    projectRoot,
    level: warningLevel,
  });

  data = Buffer.from(
    getNativeInjectionCode(
      [],
      [productionJS],
      Boolean(config.reactNativeCSS?.globalClassNamePolyfill),
    ),
  );

  // Expo's graph optimizer (tree shaking) leaves modules as untransformed ESM and
  // finishes them in a serializer pass that skips every path ending in `.css`, so
  // this module would never be wrapped. Transform it fully here instead.
  const transform = await worker.transform(
    config,
    projectRoot,
    `${filePath}.js`,
    data,
    {
      ...options,
      customTransformOptions: {
        ...options.customTransformOptions,
        optimize: false,
      },
    },
  );

  // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access
  (transform as any).output[0].data.css = {
    skipCache: true,
    code: "",
  };

  return transform;
}
