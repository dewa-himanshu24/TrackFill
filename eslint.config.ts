import { createConfig } from './packages/config/src/eslint.ts';

// Lints only repo-root files (scripts, tool configs); each workspace package lints itself.
export default [
  { ignores: ['apps/**', 'packages/**', 'e2e/**', 'fixtures/**'] },
  ...createConfig({ tsconfigRootDir: import.meta.dirname, env: 'node' }),
];
