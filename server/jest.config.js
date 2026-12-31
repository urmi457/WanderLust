export default {
  testEnvironment: "node",
  transform: {}, // native ESM, no Babel
  setupFiles: ["<rootDir>/tests/setupEnv.js"],
  testMatch: ["<rootDir>/tests/**/*.test.js"],
  testTimeout: 60000, // first run downloads a MongoDB binary for mongodb-memory-server
};
