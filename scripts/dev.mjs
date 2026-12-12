import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const isWindows = process.platform === "win32";

function resolvePython() {
  const candidates = isWindows
    ? [
        path.join(rootDir, ".venv", "Scripts", "python.exe"),
        "python",
      ]
    : [
        path.join(rootDir, ".venv", "bin", "python"),
        "python3",
        "python",
      ];

  for (const candidate of candidates) {
    if (candidate.includes(path.sep)) {
      if (fs.existsSync(candidate)) return candidate;
    } else {
      return candidate;
    }
  }
  return "python";
}

function ensureFrontendDeps() {
  const nodeModulesPath = path.join(rootDir, "frontend", "node_modules");
  if (!fs.existsSync(nodeModulesPath)) {
    console.log("[setup] Installing frontend dependencies...");
    execSync("npm install", {
      cwd: path.join(rootDir, "frontend"),
      stdio: "inherit",
    });
  }
}

function prefixStream(stream, label, colorCode) {
  let buffer = "";
  stream.on("data", (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.length > 0) {
        console.log(`\x1b[${colorCode}m[${label}]\x1b[0m ${line}`);
      }
    }
  });
  stream.on("end", () => {
    if (buffer.length > 0) {
      console.log(`\x1b[${colorCode}m[${label}]\x1b[0m ${buffer}`);
    }
  });
}

ensureFrontendDeps();

const pythonExe = resolvePython();
console.log("\x1b[36m[ssa-bunk]\x1b[0m Starting Backend (http://127.0.0.1:8000) and Frontend (http://localhost:5173)...");

const backend = spawn(
  pythonExe,
  ["-m", "uvicorn", "backend.app.main:app", "--reload", "--host", "127.0.0.1", "--port", "8000"],
  { cwd: rootDir, env: process.env }
);

const frontend = isWindows
  ? spawn("cmd.exe", ["/c", "npm", "--prefix", "frontend", "run", "dev"], {
      cwd: rootDir,
      env: process.env,
    })
  : spawn("npm", ["--prefix", "frontend", "run", "dev"], {
      cwd: rootDir,
      env: process.env,
    });

prefixStream(backend.stdout, "backend", "32");
prefixStream(backend.stderr, "backend", "32");
prefixStream(frontend.stdout, "frontend", "34");
prefixStream(frontend.stderr, "frontend", "34");

let shuttingDown = false;

function killTree(child) {
  if (!child || child.killed || child.pid === undefined) return;
  if (isWindows) {
    try {
      execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: "ignore" });
    } catch {
      // already exited
    }
  } else {
    child.kill("SIGTERM");
  }
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  killTree(backend);
  killTree(frontend);
  process.exit(exitCode);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

backend.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`\x1b[31m[backend]\x1b[0m Exited with code ${code ?? 0}`);
    shutdown(code ?? 1);
  }
});

frontend.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`\x1b[31m[frontend]\x1b[0m Exited with code ${code ?? 0}`);
    shutdown(code ?? 1);
  }
});
