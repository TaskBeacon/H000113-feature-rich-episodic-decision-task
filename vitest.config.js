import { fileURLToPath } from "node:url";

export default {
  resolve: {
    alias: {
      "psyflow-web": fileURLToPath(new URL("../psyflow-web/src/index.ts", import.meta.url))
    }
  },
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.js"]
  }
};
