import js from '@eslint/js';
import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import { defineConfig } from 'eslint/config';
import type { Linter } from 'eslint';

interface ConfigOptions {
  /** Absolute path of the package being linted (pass `import.meta.dirname`). */
  readonly tsconfigRootDir: string;
  /** Globals for the runtime the code runs in. */
  readonly env: 'node' | 'browser';
  /** Extra flat-config entries for this package (React plugins, etc.). */
  readonly extra?: readonly Linter.Config[];
}

const IGNORES = ['**/dist/**', '**/.output/**', '**/.wxt/**', '**/coverage/**', '**/*.gen.ts'];

/**
 * The one ESLint setup for every package. Rules mirror PROMPT.md §5.0: strict
 * type-checked TypeScript, no silent disables, and size limits as warnings
 * (reported by CI, not failing it).
 */
export function createConfig(options: ConfigOptions): Linter.Config[] {
  return defineConfig(
    { ignores: IGNORES },
    js.configs.recommended,
    tseslint.configs.strictTypeChecked,
    tseslint.configs.stylisticTypeChecked,
    comments.recommended,
    {
      languageOptions: {
        globals: options.env === 'node' ? globals.node : globals.browser,
        parserOptions: {
          projectService: true,
          tsconfigRootDir: options.tsconfigRootDir,
        },
      },
      linterOptions: {
        reportUnusedDisableDirectives: 'error',
      },
      rules: {
        '@typescript-eslint/no-explicit-any': 'error',
        '@typescript-eslint/no-floating-promises': 'error',
        '@typescript-eslint/no-misused-promises': 'error',
        '@typescript-eslint/switch-exhaustiveness-check': 'error',
        '@typescript-eslint/consistent-type-imports': 'error',
        '@typescript-eslint/ban-ts-comment': [
          'error',
          { 'ts-expect-error': 'allow-with-description', minimumDescriptionLength: 10 },
        ],
        '@eslint-community/eslint-comments/require-description': 'error',
        '@eslint-community/eslint-comments/no-unlimited-disable': 'error',
        'no-console': 'error',
        eqeqeq: ['error', 'always'],
        'prefer-const': 'error',
        // Size limits are warnings on purpose: CI reports them, a comment justifies any outlier.
        complexity: ['warn', 10],
        'max-lines-per-function': ['warn', { max: 60, skipBlankLines: true, skipComments: true }],
      },
    },
    {
      files: ['**/*.test.ts', '**/*.test.tsx'],
      rules: {
        'max-lines-per-function': 'off',
      },
    },
    {
      files: ['**/*.js', '**/*.cjs', '**/*.mjs'],
      extends: [tseslint.configs.disableTypeChecked],
    },
    ...(options.extra ?? []),
    prettier,
  );
}
