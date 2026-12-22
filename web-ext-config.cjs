// web-ext config (lint/build). Only extension files ship; dev tooling is ignored.
// web-ext already ignores dotfiles and node_modules.
module.exports = {
  ignoreFiles: [
    'package.json',
    'package-lock.json',
    'web-ext-config.cjs',
    'playwright.config.js',
    'AGENTS.md',
    'CLAUDE.md',
    'docs',
    'design',
    'dev',
    'icons.yaml',
    'scripts',
    'site',
    'test',
    'video',
    'test-results',
    'playwright-report',
    'web-ext-artifacts',
    'README.md',
    'PRIVACY.md',
    'CONTRIBUTING.md',
    'SECURITY.md',
    'CHANGELOG.md',
  ],
};
