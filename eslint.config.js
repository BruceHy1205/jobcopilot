import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.output/**',
      '**/.wxt/**',
      '**/coverage/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // TypeScript already resolves identifiers; no-undef only produces false positives
      // on ambient globals here.
      'no-undef': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'separate-type-imports' }],
    },
  },
  {
    /**
     * Keeps @jc/core portable.
     *
     * The package has to run unchanged in a service worker, an extension page, a Node
     * test, and later a server. Nothing enforces that except this rule — a single
     * `chrome.storage` call or React import compiles fine locally and only fails once
     * the code is reused somewhere else, which is exactly when it is expensive to fix.
     * All IO reaches core through injected ports (ARCHITECTURE.md 5).
     */
    files: ['packages/core/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'chrome', message: 'core 必须与运行环境无关：通过 ports 注入依赖。' },
        { name: 'browser', message: 'core 必须与运行环境无关：通过 ports 注入依赖。' },
        { name: 'window', message: 'core 必须与运行环境无关。' },
        { name: 'document', message: 'core 不做 DOM 操作。' },
        { name: 'localStorage', message: 'core 不直接访问存储：由调用方传入数据。' },
        { name: 'sessionStorage', message: 'core 不直接访问存储：由调用方传入数据。' },
        { name: 'indexedDB', message: 'core 不直接访问存储：由调用方传入数据。' },
        { name: 'fetch', message: 'core 不发网络请求：走 ModelProvider。' },
        { name: 'XMLHttpRequest', message: 'core 不发网络请求：走 ModelProvider。' },
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: 'core 不含 UI。' },
            { name: 'react-dom', message: 'core 不含 UI。' },
            { name: 'ai', message: '模型 SDK 属于适配层，不属于 core。' },
          ],
          patterns: [
            { group: ['wxt', 'wxt/*'], message: 'core 不依赖扩展框架。' },
            { group: ['@wxt-dev/*'], message: 'core 不依赖扩展框架。' },
            { group: ['@ai-sdk/*'], message: '模型 SDK 属于适配层，不属于 core。' },
          ],
        },
      ],
    },
  },
);
