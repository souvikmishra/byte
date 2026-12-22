#!/usr/bin/env node
'use strict';

// Packages BYTE from the single source tree into browser-specific store zips
// (and stages the Firefox build for 0-warning `web-ext lint` / `web-ext sign`).
// Root manifest.json keeps both Chrome's service_worker and Firefox's scripts
// so local unpacked dev works in both browsers with no build step.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const ARTIFACTS_DIR = path.join(ROOT, 'web-ext-artifacts');
const SHIP_ENTRIES = ['background.js', 'content.js', 'LICENSE', 'lib', 'popup', 'icons'];

function targetManifest(manifest, target) {
  const out = JSON.parse(JSON.stringify(manifest));
  // Dev mode (dev/) is for the unpacked folder only: never in a store build.
  for (const cs of out.content_scripts || []) cs.js = cs.js.filter(f => !f.startsWith('dev/'));
  if (target === 'chrome') {
    if (out.background) delete out.background.scripts;
    delete out.browser_specific_settings;
  } else if (target === 'firefox') {
    if (out.background) delete out.background.service_worker;
  } else {
    throw new Error(`Unknown target: ${target}`);
  }
  return out;
}

function copyFiltered(src, dest) {
  fs.cpSync(src, dest, {
    recursive: true,
    filter: p => path.basename(p) !== '.DS_Store',
  });
}

function stageTarget(target, destDir) {
  fs.rmSync(destDir, { recursive: true, force: true });
  fs.mkdirSync(destDir, { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  fs.writeFileSync(
    path.join(destDir, 'manifest.json'),
    JSON.stringify(targetManifest(manifest, target), null, 2) + '\n',
    'utf8',
  );
  for (const entry of SHIP_ENTRIES) {
    copyFiltered(path.join(ROOT, entry), path.join(destDir, entry));
  }
  return manifest.version;
}

function runWebExt(args) {
  const bin = path.join(ROOT, 'node_modules', 'web-ext', 'bin', 'web-ext.js');
  execFileSync(process.execPath, [bin, ...args], { cwd: ROOT, stdio: 'inherit' });
}

function buildTarget(target) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `byte-${target}-`));
  try {
    const version = stageTarget(target, tmp);
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    runWebExt([
      'build',
      '--source-dir', tmp,
      '--artifacts-dir', ARTIFACTS_DIR,
      '--no-config-discovery',
      '--overwrite-dest',
      '--filename', `byte-${version}-${target}.zip`,
    ]);
    return path.join(ARTIFACTS_DIR, `byte-${version}-${target}.zip`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function lintFirefox() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'byte-lint-'));
  try {
    stageTarget('firefox', tmp);
    runWebExt([
      'lint',
      '--source-dir', tmp,
      '--no-config-discovery',
      '--warnings-as-errors',
    ]);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.includes('--lint')) {
    lintFirefox();
  } else {
    const stageIdx = args.indexOf('--stage-firefox');
    if (stageIdx !== -1) {
      const dest = args[stageIdx + 1];
      if (!dest) {
        console.error('Usage: node scripts/build-zips.cjs --stage-firefox <dir>');
        process.exit(1);
      }
      const version = stageTarget('firefox', path.resolve(dest));
      console.log(`Staged Firefox ${version} in ${path.resolve(dest)}`);
    } else {
      const targetArg = args.find(a => a.startsWith('--target='));
      const targets = targetArg ? [targetArg.split('=')[1]] : ['chrome', 'firefox'];
      for (const t of targets) buildTarget(t);
    }
  }
}

module.exports = { targetManifest, stageTarget, SHIP_ENTRIES };
