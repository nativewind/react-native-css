// Node ESM entry for the CommonJS tooling implementation.
import implementation from "../dist/commonjs/vite/index.js";

export const { reactNativeCSS } = implementation;
export default implementation.default;
