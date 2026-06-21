'use strict';

/**
 * file-store.js
 * ----------
 * Provides Create / Read / Update / Delete operations for code files.
 *
 * Safety strategy (this is the core design decision of the whole tool):
 *  - All operations are confined to a caller-provided root directory.
 *    The CLI defaults it to ./data but can configure it for Docker.
 *  - resolvePathWithinRoot() resolves the requested path and rejects it if the
 *    resolved absolute path is not inside the configured root. This blocks
 *    path-traversal payloads such as "../../etc/passwd" or absolute
 *    paths like "/etc/passwd".
 *  - Every operation validates state first (e.g. create refuses to
 *    clobber an existing file, update/delete/read refuse to act on a
 *    file that doesn't exist) and throws a typed FileOpsError with a
 *    clear message instead of failing silently.
 */

const fs = require('fs');
const path = require('path');

class FileOpsError extends Error {}

function ensureRoot(rootDir) {
  if (!fs.existsSync(rootDir)) {
    fs.mkdirSync(rootDir, { recursive: true });
  }
  return rootDir;
}

/**
 * Resolves `fileName` against `rootDir` and guarantees the result
 * stays inside the configured root. Throws FileOpsError otherwise.
 */
function resolvePathWithinRoot(rootDir, fileName) {
  if (!fileName || typeof fileName !== 'string') {
    throw new FileOpsError('fileName must be a non-empty string');
  }
  const normalizedRoot = path.resolve(rootDir);
  const target = path.resolve(normalizedRoot, fileName);

  if (target !== normalizedRoot && !target.startsWith(normalizedRoot + path.sep)) {
    throw new FileOpsError(`Refusing to operate outside configured root: ${fileName}`);
  }
  return target;
}

function createFile(rootDir, fileName, content = '') {
  const target = resolvePathWithinRoot(rootDir, fileName);
  if (fs.existsSync(target)) {
    throw new FileOpsError(`File already exists: ${fileName}`);
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf8');
  return { fileName, status: 'created', bytes: Buffer.byteLength(content) };
}

function readFile(rootDir, fileName) {
  const target = resolvePathWithinRoot(rootDir, fileName);
  if (!fs.existsSync(target)) {
    throw new FileOpsError(`File not found: ${fileName}`);
  }
  return fs.readFileSync(target, 'utf8');
}

function updateFile(rootDir, fileName, content, { append = false } = {}) {
  const target = resolvePathWithinRoot(rootDir, fileName);
  if (!fs.existsSync(target)) {
    throw new FileOpsError(`Cannot update, file not found: ${fileName}`);
  }
  if (append) {
    fs.appendFileSync(target, content, 'utf8');
  } else {
    fs.writeFileSync(target, content, 'utf8');
  }
  return { fileName, status: 'updated', append };
}

function deleteFile(rootDir, fileName) {
  const target = resolvePathWithinRoot(rootDir, fileName);
  if (!fs.existsSync(target)) {
    throw new FileOpsError(`Cannot delete, file not found: ${fileName}`);
  }
  fs.unlinkSync(target);
  return { fileName, status: 'deleted' };
}

function listFiles(rootDir) {
  ensureRoot(rootDir);
  return fs.readdirSync(rootDir);
}

module.exports = {
  FileOpsError,
  ensureRoot,
  resolvePathWithinRoot,
  createFile,
  readFile,
  updateFile,
  deleteFile,
  listFiles,
};
