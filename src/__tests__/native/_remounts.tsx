import { useEffect, type ReactElement } from "react";

import { render, screen } from "@testing-library/react-native";

export const remountWarning = {
  variable: (classNames: string) =>
    `ReactNativeCss: ${classNames} added or removed a variable after the initial render. This causes the components state to be reset and all children be re-mounted. Use the className 'will-change-variable' to avoid this warning. If this was caused by sibling components being added/removed, use a 'key' prop so React can track the component correctly.`,
  container: (classNames: string) =>
    `ReactNativeCss: ${classNames} added or removed a container after the initial render. This causes the components state to be reset and all children be re-mounted. This will cause unexpected behavior. Use the className 'will-change-container' to avoid this warning. If this was caused by sibling components being added/removed, use a 'key' prop so React can track the component correctly.`,
  pressableContainer: (classNames: string) =>
    `ReactNativeCss: ${classNames} added or removed a container that can be pressed after the initial render. This causes the components state to be reset and all children be re-mounted. This will cause unexpected behavior. Use the className 'will-change-container will-change-pressable' to avoid this warning. If this was caused by sibling components being added/removed, use a 'key' prop so React can track the component correctly.`,
  animation: (classNames: string) =>
    `ReactNativeCss: ${classNames} added or removed an animation after the initial render. This causes the components state to be reset and all children be re-mounted. This will cause unexpected behavior. Use the className 'will-change-animation' to avoid this warning. If this was caused by sibling components being added/removed, use a 'key' prop so React can track the component correctly.`,
  pressable: (classNames: string) =>
    `ReactNativeCss: ${classNames} added or removed a pressable state after the initial render. This causes the components state to be reset and all children be re-mounted. This will cause unexpected behavior. Use the className 'will-change-pressable' to avoid this warning. If this was caused by sibling components being added/removed, use a 'key' prop so React can track the component correctly.`,
};

// Counts the children's mounts, so a test observes a re-mount instead of inferring it from the warning
export function trackRemounts() {
  const log = jest.fn();
  const mounts = jest.fn();

  beforeAll(() => {
    jest.spyOn(console, "log").mockImplementation(log);
  });

  beforeEach(() => {
    log.mockClear();
    mounts.mockClear();
  });

  function MountCounter() {
    useEffect(() => {
      mounts();
    }, []);

    return null;
  }

  return {
    log,
    MountCounter,
    /** What each rerender logged and how many times it re-mounted the child */
    renderChanges: (first: ReactElement, ...rerenders: ReactElement[]) => {
      render(first);

      return rerenders.map((element) => {
        const logged = log.mock.calls.length;
        const mounted = mounts.mock.calls.length;
        screen.rerender(element);

        return {
          logs: log.mock.calls
            .slice(logged)
            .map(([message]) => message as string),
          remounts: mounts.mock.calls.length - mounted,
        };
      });
    },
  };
}
