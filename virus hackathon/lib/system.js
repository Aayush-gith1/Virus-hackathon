'use strict';

/**
 * system.js
 * ----------
 * Responsible for ONE thing: safely collecting read-only system metadata.
 *
 * Design principles:
 *  - Every individual lookup is wrapped so that one failing field
 *    (e.g. os.cpus() returning an empty array on an exotic platform)
 *    never crashes the whole report -> graceful degradation.
 *  - Environment variables are NOT dumped wholesale. We only ever read
 *    from an explicit whitelist (SAFE_ENV_KEYS) so the tool can never
 *    accidentally leak secrets like API keys or tokens that a process
 *    might have set in its environment.
 */

const os = require('os');

// Each OS uses different names for the same concepts. Select only the names
// native to the current platform instead of showing irrelevant Unix variables
// on Windows (or Windows variables on Unix).
const ENV_KEYS_BY_PLATFORM = {
  win32: [
    'PATH', 'USERNAME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'ComSpec',
    'LANG', 'TERM', 'NODE_ENV', 'TEMP', 'TMP', 'OS', 'COMPUTERNAME',
    'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS',
  ],
  darwin: [
    'PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'TERM', 'NODE_ENV',
    'PWD', 'TMPDIR',
  ],
  linux: [
    'PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'TERM', 'NODE_ENV',
    'PWD', 'TMPDIR', 'XDG_SESSION_TYPE', 'DISPLAY', 'WAYLAND_DISPLAY',
  ],
};

const GENERIC_ENV_KEYS = [
  'PATH', 'HOME', 'USER', 'SHELL', 'LANG', 'TERM', 'NODE_ENV', 'PWD', 'TMPDIR',
];

// Backwards-compatible union for consumers that import SAFE_ENV_KEYS.
const SAFE_ENV_KEYS = [...new Set([
  ...ENV_KEYS_BY_PLATFORM.win32,
  ...ENV_KEYS_BY_PLATFORM.darwin,
  ...ENV_KEYS_BY_PLATFORM.linux,
])];

function getSafeEnvKeys(platform = process.platform) {
  return ENV_KEYS_BY_PLATFORM[platform] || GENERIC_ENV_KEYS;
}

/**
 * Runs fn() and returns its result, or `fallback` if fn throws or
 * returns null/undefined/empty-string. Centralizes "missing value"
 * handling so every field in the report degrades the same way.
 */
function safeGet(fn, fallback = 'N/A') {
  try {
    const value = fn();
    if (value === undefined || value === null || value === '') return fallback;
    return value;
  } catch (err) {
    return fallback;
  }
}

function getSelectedEnvVars(keys = getSafeEnvKeys()) {
  const result = {};
  for (const key of keys) {
    const value = process.env[key];
    if (value !== undefined && value !== '') {
      result[key] = value;
      continue;
    }

    result[key] = 'not set (optional variable; unavailable in this process environment)';
  }
  return result;
}

function gatherSystemInfo() {
  return {
    timestamp: new Date().toISOString(),
    operatingSystem: {
      type: safeGet(() => os.type()),         // e.g. 'Linux', 'Darwin', 'Windows_NT'
      platform: safeGet(() => os.platform()),  // e.g. 'linux', 'darwin', 'win32'
      release: safeGet(() => os.release()),
      version: safeGet(() => os.version()),
    },
    cpu: {
      architecture: safeGet(() => os.arch()),  // e.g. 'x64', 'arm64'
      cores: safeGet(() => os.cpus().length),
      model: safeGet(() => os.cpus()[0].model),
    },
    hostname: safeGet(() => os.hostname()),
    node: {
      version: safeGet(() => process.version),
      execPath: safeGet(() => process.execPath),
    },
    user: {
      homeDirectory: safeGet(() => os.homedir()),
      username: safeGet(() => os.userInfo().username),
    },
    memory: {
      totalMB: safeGet(() => Math.round(os.totalmem() / 1024 / 1024)),
      freeMB: safeGet(() => Math.round(os.freemem() / 1024 / 1024)),
    },
    environmentVariables: getSelectedEnvVars(),
  };
}

module.exports = {
  gatherSystemInfo,
  getSelectedEnvVars,
  getSafeEnvKeys,
  ENV_KEYS_BY_PLATFORM,
  SAFE_ENV_KEYS,
  safeGet,
};
