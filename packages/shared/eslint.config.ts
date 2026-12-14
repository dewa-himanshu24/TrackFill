import { createConfig } from '@trackfill/config/eslint';

export default createConfig({ tsconfigRootDir: import.meta.dirname, env: 'browser' });
