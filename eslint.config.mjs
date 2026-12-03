import { createRequire } from 'module';
import eslintConfigPrettier from 'eslint-config-prettier';

const require = createRequire(import.meta.url);

const nextConfigCoreWebVitals = require('eslint-config-next/core-web-vitals');
const nextConfigTypeScript = require('eslint-config-next/typescript');

const eslintConfig = [
  {
    ignores: ['dist/**', 'node_modules/**', '.tokenbook/**', 'tokenbook-static*/**'],
  },
  ...nextConfigCoreWebVitals,
  ...nextConfigTypeScript,
  eslintConfigPrettier,
  {
    rules: {
      '@next/next/no-html-link-for-pages': 'off',
      '@next/next/no-img-element': 'off',
      // <head> в корневом layout App Router — штатный способ, правило из Pages Router.
      '@next/next/no-head-element': 'off',
    },
  },
];

export default eslintConfig;
