import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import youMightNotNeedAnEffect from 'eslint-plugin-react-you-might-not-need-an-effect';
import reactDoctor from 'eslint-plugin-react-doctor';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

/** Desktop (Vite web) React sources. */
const reactSourceFiles = ['apps/windows/src/**/*.{ts,tsx}'];

export default tseslint.config(
  // Ignore build output and generated/vendored trees.
  {
    ignores: [
      '**/dist/',
      '**/node_modules/',
      'apps/**/*.config.{js,ts}',
      'apps/windows/tauri/',
      'assets/',
      '.claude/',
      '*.config.{js,ts}',
    ],
  },

  // Base JS + TypeScript recommended rules.
  js.configs.recommended,
  ...tseslint.configs.recommended,

  // Desktop app: React + browser globals + fast refresh.
  {
    files: ['apps/windows/src/**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2021,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@tabler/*'],
              message:
                'Use Icon-suffixed imports from lucide-react in the Windows app.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "ImportDeclaration[source.value='lucide-react'] ImportDefaultSpecifier",
          message:
            'Use named Icon-suffixed lucide-react imports, for example PenIcon.',
        },
        {
          selector:
            "ImportDeclaration[source.value='lucide-react'] ImportNamespaceSpecifier",
          message:
            'Use named Icon-suffixed lucide-react imports, for example PenIcon.',
        },
        {
          selector:
            "ImportDeclaration[source.value='lucide-react'] ImportSpecifier:not([imported.name=/Icon$/])",
          message:
            'Use the Icon suffix for lucide-react imports, for example PenIcon instead of Pen.',
        },
      ],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      // React-Compiler heuristics: enforced as errors now that the codebase
      // has been migrated off the patterns they flag.
      'react-hooks/set-state-in-effect': 'error',
      'react-hooks/static-components': 'error',
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },

  // "You might not need an effect" — flags effects that should be derived
  // values, event handlers, or external-store subscriptions instead.
  youMightNotNeedAnEffect.configs.recommended,

  // React Doctor — desktop (includes React Compiler heuristics).
  {
    ...reactDoctor.configs.recommended,
    files: ['apps/windows/src/**/*.{ts,tsx}'],
  },

  // TanStack Router file routes must export `Route` and often keep route-local
  // helper components in the same module.
  {
    files: ['apps/windows/src/routes/**/*.{ts,tsx}'],
    rules: {
      'react-doctor/no-multi-comp': 'off',
      'react-doctor/only-export-components': 'off',
      'react-refresh/only-export-components': 'off',
    },
  },

  // Node-side tooling scripts (build/format helpers).
  {
    files: ['scripts/**/*.{js,mjs,cjs,ts}'],
    languageOptions: {
      globals: globals.node,
    },
  },

  // Turn off rules that conflict with Prettier; must come last.
  prettier,
);
