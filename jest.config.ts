import type { Config } from 'jest'

const config: Config = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: 'tsconfig.test.json',
      },
    ],
    // content-disposition (dependência do @fastify/static 11) é só ESM; o Jest precisa dele em CommonJS.
    // Em produção o Node 24 carrega o pacote direto.
    'node_modules[/\\\\]content-disposition[/\\\\].+\\.js$': [
      'ts-jest',
      { tsconfig: { allowJs: true, module: 'commonjs', target: 'ES2022' }, diagnostics: false },
    ],
  },
  transformIgnorePatterns: ['/node_modules/(?!content-disposition/)'],
  moduleNameMapper: {},
  // setup.ts is imported directly in each integration test file (see tests/integration/*)
  globalSetup: '<rootDir>/tests/jest.global-setup.ts',
  setupFiles: ['<rootDir>/tests/jest.setup-env.ts'],
  testTimeout: 30000,
}

module.exports = config
