import {
  cloneElement,
  memo,
  type ComponentType,
  type ReactElement,
} from "react";
import { Pressable, type PressableProps } from "react-native";

interface PressableViewProps extends PressableProps {
  takesPresses?: boolean;
}

/** Pressable without its memo(), or nothing if it isn't built that way, as when a test mocks it */
const { type: renderPressable } = Pressable as unknown as {
  type?: (props: PressableProps) => ReactElement<PressableProps>;
};

/**
 * What a View becomes to report presses: React Native's Pressable, which here can also leave presses alone, as a
 * container has to until something inside needs them. Every View uses this one, so none of that re-mounts anything.
 *
 * Pressable's own way is `disabled`, but that also tells tests, and Android, that the container is disabled. This takes
 * back what makes it more than a View from the element it renders instead
 */
export const PressableView: ComponentType<PressableViewProps> =
  typeof renderPressable === "function"
    ? memo(function PressableView(props: PressableViewProps) {
        const view = renderPressable(props);
        return props.takesPresses === false
          ? cloneElement(view, {
              accessible: props.accessible,
              focusable: props.focusable,
              onClick: undefined,
              onStartShouldSetResponder: undefined,
              takesPresses: undefined,
            } as PressableViewProps)
          : view;
      })
    : Pressable;
