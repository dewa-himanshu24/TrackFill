import { createConfig } from '@trackfill/config/eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

export default createConfig({
  tsconfigRootDir: import.meta.dirname,
  env: 'browser',
  extra: [
    reactHooks.configs.flat['recommended-latest'],
    reactRefresh.configs.vite,
    {
      // Route files export a `Route` object and keep the component private. The
      // TanStack Router plugin (autoCodeSplitting) moves each component into its own
      // module, which is what fast refresh needs, so this rule misfires here.
      files: ['src/routes/**/*.tsx'],
      rules: { 'react-refresh/only-export-components': 'off' },
    },
    {
      // TanStack Router redirects by throwing `redirect(...)`, a Response rather than an Error.
      // Allow that one type and keep the rule for everything else.
      files: ['src/routes/**/*.tsx'],
      rules: {
        '@typescript-eslint/only-throw-error': [
          'error',
          { allow: [{ from: 'package', package: '@tanstack/router-core', name: 'Redirect' }] },
        ],
      },
    },
  ],
});
