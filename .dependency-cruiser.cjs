/**
 * Import boundaries from PROMPT.md §5.0 ("Dependency direction").
 * Run with `pnpm check:boundaries`; CI fails on any violation.
 * @type {import('dependency-cruiser').IConfiguration}
 */
// Lint and test config files may use packages/config; the rules govern source code.
const TOOLING_FILES = '/(eslint|vitest|vite|wxt)\\.config\\.ts$';

module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular imports hide design problems and break tree-shaking.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'packages-never-import-apps',
      severity: 'error',
      comment: 'apps/* may depend on packages/*, never the other way round.',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'apps-never-import-other-apps',
      severity: 'error',
      comment:
        'Apps share code only through packages/* (for contracts: packages/shared). The extension never imports API code and vice versa.',
      from: { path: '^apps/([^/]+)/' },
      to: { path: '^apps/', pathNot: '^apps/$1/' },
    },
    {
      name: 'shared-imports-nothing-internal',
      severity: 'error',
      comment: 'packages/shared is the bottom layer: it imports no other workspace package.',
      from: { path: '^packages/shared/', pathNot: TOOLING_FILES },
      to: { path: '^(apps|packages)/', pathNot: '^packages/shared/' },
    },
    {
      name: 'parsers-import-only-shared',
      severity: 'error',
      comment: 'Parsers are pure (DOM in, data out) and may only use shared contracts.',
      from: { path: '^packages/parsers/', pathNot: TOOLING_FILES },
      to: { path: '^(apps|packages)/', pathNot: '^packages/(parsers|shared)/' },
    },
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      comment: 'Every import must resolve.',
      from: {},
      to: { couldNotResolve: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(node_modules|dist|\\.output|\\.wxt|coverage)/' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json'],
    },
  },
};
