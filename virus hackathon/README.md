# System File Tool

A small Node.js CLI tool built for **Thunder Hackathon 3.0** that does two things:

1. Gathers and displays read-only system / environment information.
2. Performs CRUD (Create, Read, Update, Delete) operations inside a configurable filesystem root.

## A note on the brief

The hackathon prompt is titled "Create a virus in JS," but the actual requirements describe a standard
diagnostics + file-management utility: report system info, handle missing values gracefully, document the
code, and offer CRUD on files. That's what's built here — a transparent, local, user-invoked tool. It does
not self-replicate, does not run without being explicitly invoked from the command line, does not phone
home over the network. File access is restricted to a configurable root (`./data` by default; see
"Safety strategy" below). That boundary is a deliberate design choice, and it is called out
explicitly so the evaluation criteria around error handling and code quality can be judged against intent.

## Project structure

```
system-file-tool/
├── app.js              # CLI entry point and output formatting
├── lib/
│   ├── system.js       # Collects system/environment data
│   └── file-store.js   # CRUD operations and path-boundary checks
├── data/                # Default CRUD root (overridable with FILE_TOOL_ROOT)
└── package.json
```

Splitting the CLI (`app.js`) from the logic (`lib/system.js`, `lib/file-store.js`) means each module can be
required and reused independently — e.g. `require('./lib/system').gatherSystemInfo()` works fine from
another script with no CLI involved.

## Code flow

1. `app.js` reads `process.argv` to determine the command (`sysinfo`, `list`, `create`, `read`, `update`,
   `delete`) and its arguments.
2. For `sysinfo`, it calls `gatherSystemInfo()` from `lib/system.js`, which queries Node's built-in `os`
   and `process` modules. Every individual field (CPU model, hostname, etc.) is wrapped in a `safeGet()`
   helper that catches errors and substitutes `'N/A'`, so one unsupported field on an unusual platform
   never crashes the whole report.
3. Environment variables are **not** dumped wholesale. `getSelectedEnvVars()` chooses an explicit,
   platform-specific whitelist: Windows names such as `USERNAME`, `USERPROFILE` and `ComSpec`; macOS/Linux
   names such as `USER`, `HOME` and `SHELL`; plus safe common names such as `PATH` and `NODE_ENV`. This is the
   "selected environment variables" the brief asks for, and it also means the tool structurally cannot leak
   a stray `API_KEY` or `AWS_SECRET_*` that happens to be set in the shell.
4. For file commands, `app.js` delegates to `lib/file-store.js`, which:
   - Resolves the requested filename against the configured root with `path.resolve`.
   - Verifies the resolved absolute path is still inside that root before doing anything. This blocks
     path traversal beyond the selected boundary and returns `Refusing to operate outside configured root`.
   - Validates state before acting: `create` refuses to overwrite an existing file, `read`/`update`/`delete`
     refuse to act on a file that doesn't exist — both raise a typed `FileOpsError` with a clear message
     rather than failing silently or throwing a raw stack trace.
5. Output is printed to stdout as either a human-readable report or raw JSON (`--json` flag), and the
   process exit code is set to `1` on error so the tool composes correctly with scripts/CI.

## Usage

```bash
# Human-readable system report
node app.js sysinfo

# Same report as JSON
node app.js sysinfo --json

# CRUD uses ./data by default
node app.js create hello.js "console.log('hi');"
node app.js read hello.js
node app.js update hello.js "console.log('updated');"
node app.js update hello.js "
console.log('more');" --append
node app.js delete hello.js
node app.js list
```

### Choose the file-operation root

Set `FILE_TOOL_ROOT` when the program needs to work outside `./data`.

```powershell
# Windows: allow CRUD anywhere inside this project folder
$env:FILE_TOOL_ROOT = (Get-Location).Path
node app.js create samples/example.js "console.log('created');"
```

#### Read a file outside the project on Windows

Set `FILE_TOOL_ROOT` to the directory containing the file, then pass the complete filename (including its
extension) to the `read` command:

```powershell
$env:FILE_TOOL_ROOT = 'C:\Users\bhara\.cache\yt-dlp\youtube-nsig'

# Check the exact filenames available in that directory
node app.js list

# Print the file through this tool
node app.js read b7ed0796-main.json
```

If the filename is entered as `b7ed0796-main` without `.json`, the tool correctly returns
`Error: File not found: b7ed0796-main` because that exact file does not exist.

To return to the default `./data` root in the same PowerShell session:

```powershell
Remove-Item Env:FILE_TOOL_ROOT
```

#### Create a file outside the project on Windows

This complete demo creates and manages a file inside the same external cache directory:

```powershell
# Select the external directory
$env:FILE_TOOL_ROOT = 'C:\Users\bhara\.cache\yt-dlp\youtube-nsig'

# Create a new file
node app.js create new-file.js "console.log('Hello from new file');"

# Confirm that it was created
node app.js list

# Print its content
node app.js read new-file.js

# Replace its content
node app.js update new-file.js "console.log('Updated content');"

# Delete the demo file
node app.js delete new-file.js

# Restore the default ./data root
Remove-Item Env:FILE_TOOL_ROOT
```

The created file path in this example is:

```text
C:\Users\bhara\.cache\yt-dlp\youtube-nsig\new-file.js
```

```bash
# Linux/macOS: use a mounted data directory
FILE_TOOL_ROOT=/data node app.js create projects/example.js "console.log('created');"

# Docker only: allow access to the whole container filesystem
docker run --rm -e FILE_TOOL_ROOT=/ system-file-tool node app.js list
```

The selected root remains a boundary: paths outside it are rejected. For Docker, mounting only the directory
the tool should edit is safer than mounting the host filesystem or Docker socket.

## Collected data reference

| Field | Source | Notes |
|---|---|---|
| OS type / platform / release / version | `os.type()`, `os.platform()`, `os.release()`, `os.version()` | e.g. `Linux`, `linux`, kernel release string |
| CPU architecture / cores / model | `os.arch()`, `os.cpus()` | `'N/A'` if `os.cpus()` returns empty (some containers) |
| Hostname | `os.hostname()` | |
| Node.js version / exec path | `process.version`, `process.execPath` | |
| Home directory / username | `os.homedir()`, `os.userInfo()` | |
| Total / free memory (MB) | `os.totalmem()`, `os.freemem()` | |
| Environment variables | `process.env` | OS-specific whitelist — see `ENV_KEYS_BY_PLATFORM` in `lib/system.js` |

Any system field that can't be read returns the literal string `'N/A'` instead of `undefined`, `null`, or a thrown
error, satisfying the "handle missing values gracefully" requirement.

## Safety strategy (configurable CRUD root)

A tool capable of arbitrary file create/update/delete is exactly the kind of capability that's dangerous if
left unconstrained — so the configurable boundary in `file-store.js` is the central safeguard of the whole
project: every path is resolved and checked against the configured root before any filesystem call runs, and
every test for path-traversal strings (`../../etc/...`, absolute paths) is rejected with a clear error
rather than silently succeeding or silently failing. This is exercised directly in testing — attempting
`create ../../etc/evil.js` returns `Refusing to operate outside configured root` unless the configured root
itself includes that resolved location.

## Error handling summary

- Missing/unreadable system fields → `'N/A'`, never a crash.
- Invalid or out-of-bounds file paths → `FileOpsError` with a descriptive message.
- Missing CLI arguments (e.g. `create` with no filename) → caught and printed as `Error: ...` with exit
  code `1`, never an unhandled exception / raw stack trace.
- Operating on a nonexistent file (`read`, `update`, `delete`) → explicit "file not found" error instead of
  a generic Node `ENOENT` stack trace.
