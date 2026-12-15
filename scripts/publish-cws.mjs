#!/usr/bin/env node

// Uploads an extension .zip to the Chrome Web Store Publish API v2 and submits
// it for review. Zero external dependencies (requires Node >= 22).
//
// Required env:
//   CWS_PUBLISHER_ID    Chrome Web Store publisher ID (Developer Dashboard -> Account)
//   CWS_EXTENSION_ID    Item ID (assigned after the first manual upload of v1.0.0)
//   CWS_CLIENT_ID       Google Cloud OAuth2 client ID
//   CWS_CLIENT_SECRET   Google Cloud OAuth2 client secret
//   CWS_REFRESH_TOKEN   OAuth2 refresh token with scope https://www.googleapis.com/auth/chromewebstore
//
// Optional env:
//   CWS_PUBLISH_TYPE    DEFAULT_PUBLISH (default) | STAGED_PUBLISH

import fs from 'node:fs';
import path from 'node:path';

const REQUIRED_ENV = [
  'CWS_PUBLISHER_ID',
  'CWS_EXTENSION_ID',
  'CWS_CLIENT_ID',
  'CWS_CLIENT_SECRET',
  'CWS_REFRESH_TOKEN',
];

const API_BASE = 'https://chromewebstore.googleapis.com';
const POLL_INTERVAL_MS = 5000;
const MAX_POLLS = 24; // up to 2 minutes for async package validation

function fail(msg) {
  console.error(`Error: ${msg}`);
  process.exit(1);
}

async function getAccessToken({ clientId, clientSecret, refreshToken }) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    fail(`OAuth token exchange failed (${res.status}): ${data.error_description || data.error || 'unknown error'}`);
  }
  return data.access_token;
}

async function uploadPackage(token, publisherId, itemId, zipBytes) {
  const url = `${API_BASE}/upload/v2/publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(itemId)}:upload`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/zip',
    },
    body: zipBytes,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    fail(`Upload failed (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

async function fetchStatus(token, publisherId, itemId) {
  const url = `${API_BASE}/v2/publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(itemId)}:fetchStatus`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    fail(`fetchStatus failed (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

async function waitForUpload(token, publisherId, itemId, initial) {
  let state = initial.uploadState;
  console.log(`Upload state: ${state || 'unknown'}`);
  if (state === 'SUCCEEDED') return;
  if (state && state !== 'IN_PROGRESS') {
    fail(`Upload did not succeed: ${JSON.stringify(initial)}`);
  }
  for (let i = 0; i < MAX_POLLS; i++) {
    await new Promise(r => setTimeout(r, POLL_INTERVAL_MS));
    const status = await fetchStatus(token, publisherId, itemId);
    state = status.lastAsyncUploadState;
    console.log(`Poll ${i + 1}/${MAX_POLLS}: lastAsyncUploadState=${state || 'unknown'}`);
    if (state === 'SUCCEEDED') return;
    if (state && state !== 'IN_PROGRESS') {
      fail(`Async upload validation failed: ${JSON.stringify(status)}`);
    }
  }
  fail('Timed out waiting for Chrome Web Store upload processing.');
}

async function publishItem(token, publisherId, itemId, publishType) {
  const url = `${API_BASE}/v2/publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(itemId)}:publish`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ publishType }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    fail(`Publish failed (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

async function main() {
  const zipArg = process.argv[2];
  if (!zipArg) fail('Usage: node scripts/publish-cws.mjs <path-to-zip>');
  const zipPath = path.resolve(zipArg);
  if (!fs.existsSync(zipPath)) fail(`Zip file not found: ${zipPath}`);

  const missing = REQUIRED_ENV.filter(k => !process.env[k]);
  if (missing.length) fail(`Missing required environment variables: ${missing.join(', ')}`);

  const publishType = process.env.CWS_PUBLISH_TYPE || 'DEFAULT_PUBLISH';
  if (!['DEFAULT_PUBLISH', 'STAGED_PUBLISH'].includes(publishType)) {
    fail(`Invalid CWS_PUBLISH_TYPE: ${publishType}`);
  }

  const publisherId = process.env.CWS_PUBLISHER_ID.trim();
  const itemId = process.env.CWS_EXTENSION_ID.trim();
  const zipBytes = fs.readFileSync(zipPath);

  console.log(`Authenticating with Chrome Web Store API v2...`);
  const token = await getAccessToken({
    clientId: process.env.CWS_CLIENT_ID.trim(),
    clientSecret: process.env.CWS_CLIENT_SECRET.trim(),
    refreshToken: process.env.CWS_REFRESH_TOKEN.trim(),
  });

  console.log(`Uploading ${path.basename(zipPath)} (${zipBytes.length} bytes)...`);
  const uploadResult = await uploadPackage(token, publisherId, itemId, zipBytes);
  await waitForUpload(token, publisherId, itemId, uploadResult);

  console.log(`Submitting for review (publishType=${publishType})...`);
  const publishResult = await publishItem(token, publisherId, itemId, publishType);
  console.log(`Submitted successfully: ${JSON.stringify(publishResult)}`);
}

main().catch(err => fail(err?.stack || String(err)));
