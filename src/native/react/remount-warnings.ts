/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
import { useLayoutEffect, useRef, type ComponentType } from "react";
import { Text } from "react-native";

import {
  PROVIDES_DIRECTION,
  type ComponentState,
  type Config,
} from "./useNativeCss";

type Props = Record<string, any> | undefined | null;

/** What a render put on screen. React re-mounts the children if any of the first four changes */
interface Rendered {
  containers: boolean;
  provider: boolean;
  type: ComponentType<any>;
  textIsPressable: boolean;
  state: ComponentState | undefined;
  classNames: string;
}

/**
 * Development only. Warns when a class or an inline style re-mounted the children, by comparing what React committed
 * with what it committed before. A render can be discarded or replaced, so nothing earlier knows
 */
export function useRemountWarning(
  configs: Config[],
  originalProps: Props,
  /** Undefined for an element without styles */
  state: ComponentState | undefined,
  component: ComponentType<any>,
  /** What `component` was swapped for, and its props, before any provider wraps it */
  type: ComponentType<any>,
  props: Props,
) {
  const committed = useRef<Rendered>(undefined);

  useLayoutEffect(() => {
    const previous = committed.current;
    const next: Rendered = {
      containers: Boolean(state?.containers),
      provider: Boolean(state?.variables ?? configs[0]?.keepsProvider),
      type,
      textIsPressable: component === Text && isTextPressable(props),
      state,
      classNames: describeClassNames(configs, originalProps),
    };
    committed.current = next;

    if (previous) warnOnRemount(previous, next);
  });
}

function warnOnRemount(previous: Rendered, next: Rendered) {
  // After the last class goes, name the props that had them
  const source = next.classNames || previous.classNames || "an inline style";

  if (next.provider !== previous.provider) {
    if ((next.state?.interactions ?? 0) & PROVIDES_DIRECTION) {
      console.log(
        `ReactNativeCss: an inline style added a direction after the initial render. This causes the components state to be reset and all children be re-mounted. To avoid this, give the style a direction from the start, such as { direction: isRTL ? "rtl" : undefined }, or use the className 'will-change-variable'.`,
      );
    } else {
      console.log(
        `ReactNativeCss: ${source} added or removed a variable after the initial render. This causes the components state to be reset and all children be re-mounted. Use the className 'will-change-variable' to avoid this warning. If this was caused by sibling components being added/removed, use a 'key' prop so React can track the component correctly.`,
      );
    }
  } else if (next.containers !== previous.containers) {
    warnStateChange(source, "a container", "will-change-container");
  } else if (
    next.type !== previous.type ||
    next.textIsPressable !== previous.textIsPressable
  ) {
    // Neither means the element's own press handler came or went, which is no class change
    if (Boolean(next.state?.animated) !== Boolean(previous.state?.animated)) {
      warnStateChange(source, "an animation", "will-change-animation");
    } else if (
      Boolean(next.state?.pressable) !== Boolean(previous.state?.pressable)
    ) {
      warnStateChange(source, "a pressable state", "will-change-pressable");
    }
  }
}

function warnStateChange(source: string, change: string, className: string) {
  console.log(
    `ReactNativeCss: ${source} added or removed ${change} after the initial render. This causes the components state to be reset and all children be re-mounted. This will cause unexpected behavior. Use the className '${className}' to avoid this warning. If this was caused by sibling components being added/removed, use a 'key' prop so React can track the component correctly.`,
  );
}

/** React Native's Text renders another component once it can be pressed. This is its own check */
function isTextPressable(props: Props) {
  const disabled =
    props?.disabled ??
    props?.["aria-disabled"] ??
    props?.accessibilityState?.disabled;
  return (
    (props?.onPress != null ||
      props?.onLongPress != null ||
      props?.onStartShouldSetResponder != null) &&
    disabled !== true
  );
}

function describeClassNames(configs: Config[], props: Props) {
  const described: string[] = [];
  for (const { source } of configs) {
    const value: unknown = props?.[source];
    if (typeof value === "string" && value.trim() !== "") {
      described.push(`${source} '${value}'`);
    }
  }
  return described.join(", ");
}
