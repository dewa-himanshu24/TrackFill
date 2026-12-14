import { createConfig } from '@trackfill/config/eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default createConfig({
  tsconfigRootDir: import.meta.dirname,
  env: 'browser',
  extra: [reactHooks.configs.flat['recommended-latest']],
});
