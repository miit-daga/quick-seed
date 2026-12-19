/** Tests run from src through ts-jest, so they are never compiled into dist. */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.spec.ts'],
  transform: {
    // faker 10 is ESM-only; ts-jest turns it into CommonJS for Jest.
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: { allowJs: true, esModuleInterop: true }, diagnostics: { ignoreCodes: ['TS151001'] } }],
  },
  transformIgnorePatterns: ['/node_modules/(?!@faker-js/)'],
  collectCoverageFrom: ['src/**/*.ts', '!src/**/__tests__/**'],
  coverageDirectory: 'coverage',
};
