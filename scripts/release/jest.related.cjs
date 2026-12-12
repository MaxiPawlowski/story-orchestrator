const path = require("path");
const base = require("../../jest.config.cjs");

const root = path.resolve(__dirname, "..", "..");
const stories = process.env.SO_RELATED_KIND === "stories";

module.exports = {
  ...base,
  rootDir: root,
  roots: ["<rootDir>/src", "<rootDir>/test/fixtures", "<rootDir>/test/goldens", "<rootDir>/test/support", "<rootDir>/test/findings", "<rootDir>/examples"],
  testMatch: stories ? ["<rootDir>/src/**/*.stories.tsx"] : ["<rootDir>/src/**/*.test.ts"],
  reporters: ["default"],
  setupFiles: [],
};
