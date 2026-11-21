// Minimal flat config for the NestJS backend (CommonJS, decorators).
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    ignores: ['dist/**', 'node_modules/**'],
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      // Existing service files predate this flat config; surface hygiene debt
      // as warnings first, then promote after the baseline is cleaned.
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-empty-object-type': 'warn',
      'no-control-regex': 'warn',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-useless-assignment': 'warn',
      'no-useless-escape': 'off',
      'preserve-caught-error': 'warn',
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
);
