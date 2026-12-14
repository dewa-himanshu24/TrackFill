import { createConfig } from './src/eslint.ts';

export default createConfig({ tsconfigRootDir: import.meta.dirname, env: 'node' });
