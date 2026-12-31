/* eslint-disable */
import { inspect } from "node:util";

import { debug } from "debug";
import {
  type ContainerRule,
  type CustomAtRules,
  type MediaRule,
  type ParsedComponent,
  type PropertyRule,
  type Rule,
  type Visitor,
  type Warning,
} from "lightningcss";

import {
  maybeMutateReactNativeOptions,
  parsePropAtRule,
  parsePropDeclarations,
} from "./atRules";
import type {
  CompilerOptions,
  ContainerQuery,
  StyleDescriptor,
  StyleRuleMapping,
} from "./compiler.types";
import { isComputationallyIndependent } from "./computational-independence";
import { parseContainerCondition } from "./container-query";
import {
  keepLengthUnit,
  parseAngle,
  parseColor,
  parseDeclaration,
  parseLength,
  reduceParseUnparsed,
  round,
} from "./declarations";
import { unparseIndividualTransform } from "./individual-transforms";
import {
  blockLocalVarNames,
  declarationCount,
  foldDeclaration,
  planVariableInlining,
  type VariableInliningPlan,
} from "./inline-variables";
import { extractKeyFrames } from "./keyframes";
import { lightningcssLoader } from "./lightningcss-loader";
import { canMatch, parseMediaQuery } from "./media-query";
import { resolveRootFontSize } from "./root-font-size";
import { StylesheetBuilder } from "./stylesheet";
import { supportsConditionValid } from "./supports";

const defaultLogger = debug("react-native-css:compiler");

// lightningcss reports this package's own at-rule as unknown
const OWN_AT_RULE_WARNING = "Unknown at rule: @nativeMapping";

// The warning is the only record of what lightningcss could not parse; only the first pass reads the author's CSS
function reportSyntaxWarnings(
  builder: StylesheetBuilder,
  warnings: Warning[],
): void {
  for (const warning of warnings) {
    if (warning.message !== OWN_AT_RULE_WARNING) {
      builder.addSyntaxWarning(warning.message);
    }
  }
}

/**
 * Converts a CSS file to a collection of style declarations that can be used with the StyleSheet API
 *
 * @param code - The CSS file contents
 * @param options - Compiler options
 * @returns A `ReactNativeCssStyleSheet` that can be passed to `StyleSheet.register` or used with a custom runtime
 */
export function compile(
  code: Uint8Array | string,
  options: CompilerOptions = {},
) {
  const compilerOptions: CompilerOptions = { ...options };

  const { logger = defaultLogger } = compilerOptions;

  const isLoggerEnabled =
    "enabled" in logger ? logger.enabled : Boolean(logger);

  const features = Object.assign({}, compilerOptions.features);

  if (
    compilerOptions.selectorPrefix &&
    compilerOptions.selectorPrefix.startsWith(".")
  ) {
    compilerOptions.selectorPrefix = compilerOptions.selectorPrefix.slice(1);
  }

  logger(`Features ${JSON.stringify(features)}`);

  if (process.env.NODE_ENV !== "production") {
    if (defaultLogger.enabled) {
      // Decoded once: a `Uint8Array` that is not a `Buffer` stringifies to its bytes, not its text.
      const source =
        typeof code === "string" ? code : new TextDecoder().decode(code);
      defaultLogger(source);
    }
  }

  const builder = new StylesheetBuilder(compilerOptions);

  const { lightningcss, Features, unresolvedColorScale } = lightningcssLoader();
  builder.unresolvedColorScale = unresolvedColorScale;

  logger(`Lightningcss first pass`);

  /**
   * Use the lightningcss library to traverse the CSS AST and extract style declarations and animations
   *
   * devongovett on Aug 20, 2023
   * > calc simplification happens during the initial parse phase, which is before custom visitors run. Currently there is not an additional simplification pass done after transforms, resulting in the output you see here.
   * https://github.com/parcel-bundler/lightningcss/issues/554#issuecomment-1685143494
   *
   * Due to the above issue, we run lightningcss twice
   */

  // Determine the effective rem multiplier for compile-time inlining.
  // If inlineRem is explicitly set, use that. Otherwise, resolve it from the
  // parsed `:root` `font-size` in StyleSheet() (after static variable folding).
  const explicitInlineRem = compilerOptions.inlineRem;
  let effectiveRem: number | false = explicitInlineRem ?? 14;

  const inlining = compilerOptions.inlineVariables;

  let inliningPlan: VariableInliningPlan | undefined;
  let currentLocals: ReadonlySet<string> | undefined;
  let remainingInBlock = 0;
  let keyframeQueue:
    | { locals: ReadonlySet<string> | undefined; remaining: number }[]
    | undefined;
  let keyframeIndex = 0;

  const firstPassVisitor: Visitor<CustomAtRules> = {
    // Registered from the first pass, since lightningcss prints only the last @property of a name, valid or not.
    // Returns nothing so lightningcss never deserializes untouched rules back across the visitor boundary.
    StyleSheet(sheet) {
      const registrations = collectRegistrations(sheet.rules);

      if (inlining !== false) {
        const nonInheriting = collectNonInheritingRegistrations(
          registrations,
          compilerOptions,
          builder.unresolvedColorScale,
        );
        inliningPlan = planVariableInlining(
          sheet,
          inlining?.exclude ?? [],
          nonInheriting,
          new Set(
            [...registrations.keys()].filter(
              (name) => registrations.get(name)?.initialValue != null,
            ),
          ),
        );
      }

      if (explicitInlineRem === undefined) {
        const rootFontSize = resolveRootFontSize(sheet.rules, builder);
        effectiveRem =
          rootFontSize.kind === "static"
            ? rootFontSize.value
            : rootFontSize.kind === "dynamic"
              ? false
              : 14;
        compilerOptions.inlineRem = effectiveRem;
      }

      registerProperties(registrations, builder);
    },
    Rule(rule) {
      if (
        rule.type === "unknown" &&
        ["cssInterop", "react-native"].includes(rule.value.name)
      ) {
        throw new Error(
          `Unsupported @${rule.value.name} configuration. Use the compiler inlineVariables.exclude option to preserve variables, @media (prefers-color-scheme: dark) for dark mode, and React Native Appearance.setColorScheme() for manual selection.`,
        );
      }
      // Reject before variable inlining can erase an unsupported condition and
      // accidentally turn its values into unconditional declarations.
      if (
        rule.type === "style" &&
        rule.value.selectors.some(
          (selector) =>
            selector.some(
              (part) => part.type === "pseudo-class" && part.kind === "root",
            ) &&
            selector.some(
              (part) =>
                part.type === "class" ||
                (part.type === "attribute" && part.name === "class"),
            ),
        )
      ) {
        throw new Error(
          "Class-qualified :root selectors are unsupported on native. Use @media (prefers-color-scheme: dark) for dark mode, and React Native Appearance.setColorScheme() for manual selection.",
        );
      }

      if (!inliningPlan) return;

      if (rule.type === "style" || rule.type === "nested-declarations") {
        keyframeQueue = undefined;
        const count = declarationCount(rule.value.declarations);
        currentLocals =
          count > 0
            ? blockLocalVarNames(rule.value.declarations, inliningPlan)
            : undefined;
        remainingInBlock = currentLocals ? count : 0;
      } else if (rule.type === "keyframes") {
        currentLocals = undefined;
        remainingInBlock = 0;
        keyframeQueue = undefined;
        let anyLocals = false;
        const queue: {
          locals: ReadonlySet<string> | undefined;
          remaining: number;
        }[] = [];
        for (const keyframe of rule.value.keyframes) {
          const count = declarationCount(keyframe.declarations);
          if (count === 0) continue;
          const locals = blockLocalVarNames(
            keyframe.declarations,
            inliningPlan,
          );
          if (locals) anyLocals = true;
          queue.push({ locals, remaining: count });
        }
        if (anyLocals) {
          keyframeQueue = queue;
          keyframeIndex = 0;
        }
      }
    },
  };

  if (explicitInlineRem !== false) {
    firstPassVisitor.Length = (length) => {
      if (effectiveRem === false || length.unit !== "rem") {
        return undefined;
      }

      return {
        unit: "px",
        value: round(length.value * effectiveRem),
      };
    };
  }

  firstPassVisitor.Declaration = (decl) => {
    let locals: ReadonlySet<string> | undefined;
    if (keyframeQueue !== undefined) {
      const entry = keyframeQueue[keyframeIndex];
      if (entry) {
        locals = entry.locals;
        entry.remaining--;
        if (entry.remaining === 0) {
          keyframeIndex++;
          if (keyframeIndex >= keyframeQueue.length) {
            keyframeQueue = undefined;
          }
        }
      }
    } else if (remainingInBlock > 0) {
      locals = currentLocals;
      remainingInBlock--;
      if (remainingInBlock === 0) {
        currentLocals = undefined;
      }
    }

    const unparsed = unparseIndividualTransform(decl);
    if (unparsed) {
      return unparsed;
    }

    if (inliningPlan) {
      return foldDeclaration(decl, inliningPlan, locals);
    }

    return undefined;
  };

  const { code: firstPass, warnings: firstPassWarnings } = lightningcss({
    code: typeof code === "string" ? new TextEncoder().encode(code) : code,
    include: Features.DoublePositionGradients | Features.ColorFunction,
    exclude: Features.VendorPrefixes,
    visitor: firstPassVisitor,
    filename: options.filename ?? "style.css",
    projectRoot: options.projectRoot ?? process.cwd(),
    // A rule or declaration that fails to parse is dropped and its siblings survive (css-syntax-3 §5)
    errorRecovery: true,
  });

  if (isLoggerEnabled) {
    const MAX_LOG_SIZE = 100 * 1024; // 100KB
    if (firstPass.length <= MAX_LOG_SIZE) {
      logger(firstPass.toString());
    } else {
      logger(
        `firstPass buffer too large to log in full (${firstPass.length} bytes). Preview: ` +
          firstPass.subarray(0, 1024).toString() +
          "...",
      );
    }
  }

  logger(`Lightningcss second pass`);

  const customAtRules: CustomAtRules = {
    "react-native": {
      body: "declaration-list",
    },
  };

  const visitor: Visitor<typeof customAtRules> = {
    Rule(rule) {
      maybeMutateReactNativeOptions(rule, builder);
    },
    StyleSheetExit(sheet) {
      if (isLoggerEnabled) {
        logger(`Found ${sheet.rules.length} rules to process`);
        logger(
          inspect(sheet.rules, { depth: null, colors: true, compact: false }),
        );
      }

      for (const rule of sheet.rules) {
        // Extract the style declarations and animations from the current rule
        extractRule(rule, builder);
        // We have processed this rule, so now delete it from the AST
      }

      logger(`Exiting lightningcss`);
    },
  };

  lightningcss({
    code: firstPass,
    visitor,
    filename: options.filename ?? "style.css",
    projectRoot: options.projectRoot ?? process.cwd(),
    errorRecovery: true,
  });

  reportSyntaxWarnings(builder, firstPassWarnings);

  return {
    stylesheet: () => builder.getNativeStyleSheet(),
    warnings: () => builder.getWarnings(),
  };
}

/**
 * Extracts style declarations and animations from a given CSS rule, based on its type.
 */
function extractRule(
  rule: Rule,
  builder: StylesheetBuilder,
  mapping: StyleRuleMapping = {},
) {
  // Check the rule's type to determine which extraction function to call
  switch (rule.type) {
    case "keyframes": {
      // If the rule is a keyframe animation, extract it with the `extractKeyFrames` function
      extractKeyFrames(rule.value, builder);
      break;
    }
    case "container": {
      // If the rule is a container, extract it with the `extractedContainer` function
      extractContainer(rule.value, builder, mapping);
      break;
    }
    case "media": {
      // If the rule is a media query, extract it with the `extractMedia` function
      extractMedia(rule.value, builder, mapping);
      break;
    }
    case "nested-declarations": {
      const value = rule.value;

      const declarationBlock = value.declarations;
      if (declarationBlock) {
        mapping = {
          ...mapping,
          ...parsePropDeclarations(declarationBlock.declarations),
          ...parsePropDeclarations(declarationBlock.importantDeclarations),
        };

        if (declarationBlock.declarations?.length) {
          builder.newNestedRule({ mapping });
          for (const declaration of declarationBlock.declarations) {
            parseDeclaration(declaration, builder);
          }
          builder.applyRuleToSelectors();
        }

        if (declarationBlock.importantDeclarations?.length) {
          builder.newNestedRule({ mapping, important: true });
          for (const declaration of declarationBlock.importantDeclarations) {
            parseDeclaration(declaration, builder);
          }
          builder.applyRuleToSelectors();
        }
      }
      break;
    }
    case "style": {
      const value = rule.value;

      const declarationBlock = value.declarations;
      mapping = {
        ...mapping,
        ...parsePropAtRule(value.rules),
        ...parsePropDeclarations(declarationBlock?.declarations),
        ...parsePropDeclarations(declarationBlock?.importantDeclarations),
      };

      // If the rule is a style declaration, extract it with the `getExtractedStyle` function and store it in the `declarations` map
      builder = builder.fork("style", value.selectors);

      if (declarationBlock) {
        if (declarationBlock.declarations?.length) {
          builder.newRule(mapping);
          for (const declaration of declarationBlock.declarations) {
            parseDeclaration(declaration, builder);
          }
          builder.applyRuleToSelectors();
        }

        if (declarationBlock.importantDeclarations?.length) {
          builder.newRule(mapping, { important: true });
          for (const declaration of declarationBlock.importantDeclarations) {
            parseDeclaration(declaration, builder);
          }
          builder.applyRuleToSelectors();
        }
      }

      if (value.rules) {
        for (const nestedRule of value.rules) {
          extractRule(nestedRule, builder, mapping);
        }
      }

      break;
    }
    case "layer-block":
      for (const layerRule of rule.value.rules) {
        extractRule(layerRule, builder, mapping);
      }
      break;
    case "supports":
      if (supportsConditionValid(rule.value.condition)) {
        for (const layerRule of rule.value.rules) {
          extractRule(layerRule, builder, mapping);
        }
      }
      break;
    case "property":
    case "custom":
    case "font-face":
    case "font-palette-values":
    case "font-feature-values":
    case "namespace":
    case "layer-statement":
    case "view-transition":
    case "ignored":
    case "unknown":
    case "import":
    case "page":
    case "counter-style":
    case "moz-document":
    case "nesting":
    case "viewport":
    case "custom-media":
    case "scope":
    case "starting-style":
      break;
  }
}

/**
 * This function takes in a MediaRule object, an CompilerCollection object and a CssToReactNativeRuntimeOptions object,
 * and returns an array of MediaQuery objects representing styles extracted from screen media queries.
 *
 * @param mediaRule - The MediaRule object containing the media query and its rules.
 * @param collection - The CompilerCollection object to use when extracting styles.
 * @param parseOptions - The CssToReactNativeRuntimeOptions object to use when parsing styles.
 *
 * @returns undefined if no screen media queries are found in the mediaRule, else it returns the extracted styles.
 */
function extractMedia(
  mediaRule: MediaRule,
  builder: StylesheetBuilder,
  mapping: StyleRuleMapping,
) {
  // Comma separated queries are alternatives. Each branch inherits the outer
  // conditions without adding its siblings as required conjunctions.
  for (const mediaQuery of mediaRule.query.mediaQueries) {
    const queryBuilder = builder.fork("media");
    if (!parseMediaQuery(mediaQuery, queryBuilder)) {
      continue;
    }
    for (const rule of mediaRule.rules) {
      extractRule(rule, queryBuilder, mapping);
    }
  }
}

/**
 * @param containerRule - The ContainerRule object containing the container query and its rules.
 * @param collection - The CompilerCollection object to use when extracting styles.
 * @param parseOptions - The CssToReactNativeRuntimeOptions object to use when parsing styles.
 */
function extractContainer(
  containerRule: ContainerRule,
  builder: StylesheetBuilder,
  mapping: StyleRuleMapping,
) {
  builder = builder.fork("container");

  const query: ContainerQuery = {};

  // lightningcss >= 1.31.0 parses a name-only `@container card { }` with a null condition (parcel-bundler/lightningcss#1125): it matches any ancestor container of that name
  if (containerRule.condition) {
    const condition = parseContainerCondition(containerRule.condition, builder);
    if (!condition || !canMatch(condition)) {
      // An unsupported condition must not turn into an unconditional container.
      return;
    }
    query.m = condition;
  } else if (!containerRule.name) {
    // Defensive: lightningcss rejects `@container {}` at parse time today,
    // but ContainerRule types both fields as nullable and an empty `{}` query
    // would match any unnamed ancestor container via DEFAULT_CONTAINER_NAME.
    return;
  }

  if (containerRule.name) {
    query.n = `c:${containerRule.name}`;
  }

  builder.addContainerQuery(query);

  // Iterate over all rules inside the containerRule and extract their styles using the updated CompilerCollection
  for (const rule of containerRule.rules) {
    extractRule(rule, builder, mapping);
  }
}

function isValidRegistration({ initialValue }: PropertyRule): boolean {
  return initialValue == null || isComputationallyIndependent(initialValue);
}

// Browsers register the last valid @property of a name, in a layer, in @container and under an @supports that holds, and one in @media only while it matches
function collectRegistrations(
  rules: readonly Rule[],
  conditional = false,
  registrations = new Map<string, PropertyRule>(),
) {
  for (const rule of rules) {
    switch (rule.type) {
      case "property":
        if (!conditional && isValidRegistration(rule.value)) {
          registrations.set(rule.value.name, rule.value);
        }
        break;
      case "media":
        collectRegistrations(rule.value.rules, true, registrations);
        break;
      case "supports":
        collectRegistrations(
          rule.value.rules,
          conditional || !supportsConditionValid(rule.value.condition),
          registrations,
        );
        break;
      case "container":
      case "layer-block":
        collectRegistrations(rule.value.rules, conditional, registrations);
        break;
    }
  }

  return registrations;
}

function collectNonInheritingRegistrations(
  registrations: ReadonlyMap<string, PropertyRule>,
  options: CompilerOptions,
  unresolvedColorScale: StylesheetBuilder["unresolvedColorScale"],
): ReadonlySet<string> {
  const nonInheriting = new Set<string>();
  let probeBuilder: StylesheetBuilder | undefined;

  for (const [name, { inherits, initialValue }] of registrations) {
    if (inherits) continue;

    if (initialValue != null) {
      if (!probeBuilder) {
        probeBuilder = new StylesheetBuilder(options);
        probeBuilder.unresolvedColorScale = unresolvedColorScale;
      }
      if (parsePropertyInitialValue(initialValue, probeBuilder) === undefined) {
        continue;
      }
    }

    nonInheriting.add(name);
  }

  return nonInheriting;
}

// Registers the properties whose initial value has a descriptor
function registerProperties(
  registrations: ReadonlyMap<string, PropertyRule>,
  builder: StylesheetBuilder,
): void {
  for (const [name, { inherits, initialValue }] of registrations) {
    const value =
      initialValue == null
        ? undefined
        : parsePropertyInitialValue(initialValue, builder);

    // Left unregistered, since without its initial value the property would fall back where CSS gives that value
    if (initialValue != null && value === undefined) {
      continue;
    }

    builder.registerProperty(name.slice(2), inherits, value);
  }
}

function parsePropertyInitialValue(
  component: ParsedComponent,
  builder: StylesheetBuilder,
): StyleDescriptor {
  switch (component.type) {
    case "length":
    case "length-percentage":
      // As a custom property's length, which a line height must tell from a number
      return keepLengthUnit(parseLength(component.value, builder), "@property");
    case "number":
    case "integer":
      return round(component.value);
    case "percentage":
      return `${round(component.value * 100)}%`;
    case "color":
      return parseColor(component.value, builder);
    case "angle":
      return parseAngle(component.value, builder);
    case "token-list":
      return reduceParseUnparsed(component.value, builder, "@property", false);
    case "custom-ident":
    case "literal":
      return component.value;
    case "repeated": {
      const results = component.value.components.map((item) =>
        parsePropertyInitialValue(item, builder),
      );
      if (results.includes(undefined)) {
        return undefined;
      }
      // Unwrap single-child repeated values so downstream consumers get a
      // scalar instead of a 1-element array. For example, `<length>+` with
      // initial-value `10px` should produce the same shape as `<length>`.
      if (results.length === 1) {
        return results[0];
      }

      return component.value.multiplier.type === "comma"
        ? results.map((result) => [result])
        : results;
    }
    default:
      return undefined;
  }
}
