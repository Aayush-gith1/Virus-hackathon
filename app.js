#!/usr/bin/env node
'use strict';

/**
 * app.js
 * --------
 * CLI entry point. Parses argv, dispatches to system.js or file-store.js,
 * and formats output. Keeping this file thin (no business logic) means
 * system.js and file-store.js can be unit-tested or reused independently
 * (e.g. required from another Node script) without touching the CLI.
 */

const path = require('path');
const { gatherSystemInfo } = require('./lib/system');
const fileStore = require('./lib/file-store');

// Local runs default to ./data. In a container, FILE_TOOL_ROOT can point
// at a mounted directory (recommended) or at / for the whole container.
const FILE_ROOT = path.resolve(process.env.FILE_TOOL_ROOT || path.join(__dirname, 'data'));

function printUsage() {
  console.log(`
System File Tool

Usage:
  node app.js sysinfo [--json]
  node app.js list
  node app.js create <fileName> "<content>"
  node app.js read <fileName>
  node app.js update <fileName> "<content>" [--append]
  node app.js delete <fileName>

File operation root:
  ${FILE_ROOT}

Override it with the FILE_TOOL_ROOT environment variable.
`);
}

function printSystemInfo(asJson) {
  const info = gatherSystemInfo();

  if (asJson) {
    console.log(JSON.stringify(info, null, 2));
    return;
  }

  console.log('\n=== SYSTEM INFORMATION REPORT ===\n');
  console.log(`Generated At      : ${info.timestamp}`);
  console.log(`OS Type           : ${info.operatingSystem.type}`);
  console.log(`OS Platform       : ${info.operatingSystem.platform}`);
  console.log(`OS Release        : ${info.operatingSystem.release}`);
  console.log(`OS Version        : ${info.operatingSystem.version}`);
  console.log(`CPU Architecture  : ${info.cpu.architecture}`);
  console.log(`CPU Cores         : ${info.cpu.cores}`);
  console.log(`CPU Model         : ${info.cpu.model}`);
  console.log(`Hostname          : ${info.hostname}`);
  console.log(`Node.js Version   : ${info.node.version}`);
  console.log(`Node Exec Path    : ${info.node.execPath}`);
  console.log(`Home Directory    : ${info.user.homeDirectory}`);
  console.log(`Username          : ${info.user.username}`);
  console.log(`Total Memory (MB) : ${info.memory.totalMB}`);
  console.log(`Free Memory (MB)  : ${info.memory.freeMB}`);
  const platformNames = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' };
  const platformName = platformNames[info.operatingSystem.platform] || info.operatingSystem.platform;
  console.log(`\n--- Selected ${platformName} Environment Variables (whitelisted only) ---`);
  console.log('(Missing variables are explained below; they are not system errors.)');
  const envKeyWidth = Math.max(...Object.keys(info.environmentVariables).map((key) => key.length)) + 2;
  for (const [key, value] of Object.entries(info.environmentVariables)) {
    console.log(`${key.padEnd(envKeyWidth)}: ${value}`);
  }
  console.log('');
}

function main() {
  const [, , command, ...args] = process.argv;
  fileStore.ensureRoot(FILE_ROOT);

  try {
    switch (command) {
      case 'sysinfo':
        printSystemInfo(args.includes('--json'));
        break;

      case 'list': {
        const files = fileStore.listFiles(FILE_ROOT);
        console.log(files.length ? files.join('\n') : '(configured root is empty)');
        break;
      }

      case 'create': {
        const [fileName, content = ''] = args;
        if (!fileName) throw new Error('fileName is required');
        console.log(fileStore.createFile(FILE_ROOT, fileName, content));
        break;
      }

      case 'read': {
        const [fileName] = args;
        if (!fileName) throw new Error('fileName is required');
        console.log(fileStore.readFile(FILE_ROOT, fileName));
        break;
      }

      case 'update': {
        const append = args.includes('--append');
        const positional = args.filter((a) => a !== '--append');
        const [fileName, content = ''] = positional;
        if (!fileName) throw new Error('fileName is required');
        console.log(fileStore.updateFile(FILE_ROOT, fileName, content, { append }));
        break;
      }

      case 'delete': {
        const [fileName] = args;
        if (!fileName) throw new Error('fileName is required');
        console.log(fileStore.deleteFile(FILE_ROOT, fileName));
        break;
      }

      default:
        printUsage();
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exitCode = 1;
  }
}

main();
