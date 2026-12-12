const path = require("path");
const { readFileSync } = require("fs");

const affected = (() => {
  try {
    return process.env.SO_AFFECTED ? JSON.parse(readFileSync(process.env.SO_AFFECTED, "utf8")) : null;
  } catch {
    return null;
  }
})();
const onlyTests = affected && Array.isArray(affected.tests) ? affected.tests.map((file) => `<rootDir>/${file}`) : null;

const swc = (tsx) => ({ jsc: { parser: { syntax: "typescript", tsx }, transform: { react: { runtime: "automatic" } }, target: "es2020" }, module: { type: "commonjs" } });

module.exports = {
  cacheDirectory: process.env.SO_JEST_CACHE || path.join(__dirname, ".build", "jest-cache"),
  testEnvironment: "node",
  roots: ["<rootDir>/src"],
  testMatch: onlyTests ?? ["**/*.test.ts"],
  transform: {
    "^.+\\.ts$": ["@swc/jest", swc(false)],
    "^.+\\.tsx$": ["@swc/jest", swc(true)],
  },
  moduleNameMapper: {
    "^@components/(.*)$": "<rootDir>/src/components/$1",
    "^@services/(.*)$": "<rootDir>/src/services/$1",
    "^@utils/(.*)$": "<rootDir>/src/utils/$1",
    "^@constants/(.*)$": "<rootDir>/src/constants/$1",
    "^@engine/(.*)$": "<rootDir>/src/engine/$1",
    "^@runtime/(.*)$": "<rootDir>/src/runtime/$1",
    "^@extraction/(.*)$": "<rootDir>/src/extraction/$1",
    "^@pacing/(.*)$": "<rootDir>/src/pacing/$1",
    "^@generation/(.*)$": "<rootDir>/src/generation/$1",
    "^@memory/(.*)$": "<rootDir>/src/memory/$1",
    "^@copilot/(.*)$": "<rootDir>/src/copilot/$1",
    "^@talk/(.*)$": "<rootDir>/src/talk/$1",
    "^@wizard/(.*)$": "<rootDir>/src/wizard/$1",
    "^@stagecraft/(.*)$": "<rootDir>/src/stagecraft/$1",
    "^@judge/(.*)$": "<rootDir>/src/judge/$1",
    "^@features/(.*)$": "<rootDir>/src/features/$1",
    "^@guide/(.*)$": "<rootDir>/src/guide/$1",
    "^@backdrop/(.*)$": "<rootDir>/src/backdrop/$1",
    "\\.css$": "<rootDir>/test/support/styleStub.cjs",
  },
  reporters: ["default", "<rootDir>/scripts/jest-findings-reporter.cjs"],
  clearMocks: true,
  setupFiles: ["<rootDir>/test/support/gameLayer.setup.ts"],
};
