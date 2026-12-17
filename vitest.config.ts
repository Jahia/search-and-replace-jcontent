// The unit tests of the functions of the UI that React does not render. They run in Node, without the
// federation plugin of vite.config.ts.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/javascript/**/*.test.ts"],
    environment: "node",
  },
});
