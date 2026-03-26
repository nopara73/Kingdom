const fs = require("fs");
const path = require("path");
const { exec } = require("child_process");
const { rootDir, writeArtifact } = require("../../shared/kingdom/persistence");

function stampFileName(prefix, extension) {
  return `${prefix}-${Date.now()}.${extension}`;
}

function resolveTargetPath(targetPath) {
  if (!targetPath) {
    throw new Error("A target path is required.");
  }
  return path.isAbsolute(targetPath) ? targetPath : path.join(rootDir, targetPath);
}

function execCommand(command, cwd) {
  return new Promise((resolve, reject) => {
    exec(
      command,
      {
        cwd: cwd || rootDir,
        shell: true,
        windowsHide: true,
        timeout: 45000,
        maxBuffer: 1024 * 1024,
      },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(stderr || error.message));
          return;
        }
        resolve({ stdout, stderr });
      }
    );
  });
}

function openUrl(url) {
  return new Promise((resolve, reject) => {
    const command =
      process.platform === "win32"
        ? `start "" "${url}"`
        : process.platform === "darwin"
          ? `open "${url}"`
          : `xdg-open "${url}"`;

    exec(command, { shell: true, windowsHide: true }, (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

async function executeAction(action, state) {
  if (action.kind === "shell-command") {
    const result = await execCommand(action.payload.command, action.payload.cwd);
    const artifactPath = writeArtifact(
      stampFileName("shell", "txt"),
      [result.stdout, result.stderr].filter(Boolean).join("\n")
    );
    return {
      ok: true,
      message: `Shell command completed: ${action.payload.command}`,
      artifactPath,
      preview: result.stdout.slice(0, 400),
    };
  }

  if (action.kind === "write-file") {
    const targetPath = resolveTargetPath(action.payload.targetPath);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, action.payload.content || "", "utf8");
    return {
      ok: true,
      message: `Wrote file: ${targetPath}`,
      artifactPath: targetPath,
      preview: String(action.payload.content || "").slice(0, 400),
    };
  }

  if (action.kind === "append-file") {
    const targetPath = resolveTargetPath(action.payload.targetPath);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.appendFileSync(targetPath, action.payload.content || "", "utf8");
    return {
      ok: true,
      message: `Appended file: ${targetPath}`,
      artifactPath: targetPath,
      preview: String(action.payload.content || "").slice(0, 400),
    };
  }

  if (action.kind === "http-request") {
    const response = await fetch(action.payload.url, {
      method: action.payload.method || "GET",
      headers: action.payload.headers || {},
      body: action.payload.body,
    });
    const body = await response.text();
    const artifactPath = writeArtifact(
      stampFileName("http", "txt"),
      `URL: ${action.payload.url}\nSTATUS: ${response.status}\n\n${body}`
    );
    return {
      ok: response.ok,
      message: `Fetched ${action.payload.url} with status ${response.status}.`,
      artifactPath,
      preview: body.slice(0, 400),
    };
  }

  if (action.kind === "download-file") {
    const response = await fetch(action.payload.url);
    if (!response.ok) {
      return {
        ok: false,
        message: `Download failed with status ${response.status}.`,
      };
    }
    const arrayBuffer = await response.arrayBuffer();
    const destinationPath = resolveTargetPath(action.payload.destinationPath);
    fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
    fs.writeFileSync(destinationPath, Buffer.from(arrayBuffer));
    return {
      ok: true,
      message: `Downloaded ${action.payload.url} to ${destinationPath}.`,
      artifactPath: destinationPath,
    };
  }

  if (action.kind === "browser-open") {
    await openUrl(action.payload.url);
    const artifactPath = writeArtifact(
      stampFileName("browser", "txt"),
      `Opened in browser: ${action.payload.url}`
    );
    return {
      ok: true,
      message: `Opened browser destination: ${action.payload.url}`,
      artifactPath,
    };
  }

  if (action.kind === "create-identity") {
    const identity = {
      id: `identity-${Date.now()}`,
      name: action.payload.name,
      type: "operating-brand",
      ownership: "kingdom",
      status: "active",
      channels: [],
      accounts: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    state.identities.unshift(identity);
    const artifactPath = writeArtifact(
      stampFileName("identity", "json"),
      JSON.stringify(identity, null, 2)
    );
    return {
      ok: true,
      message: `Created kingdom identity: ${identity.name}`,
      artifactPath,
      preview: JSON.stringify(identity, null, 2).slice(0, 400),
    };
  }

  if (action.kind === "open-signup") {
    await openUrl(action.payload.signupUrl);
    const record = {
      serviceName: action.payload.serviceName,
      signupUrl: action.payload.signupUrl,
      launchedAt: new Date().toISOString(),
      bootstrapMode: "free-only",
    };
    const artifactPath = writeArtifact(
      stampFileName("signup", "json"),
      JSON.stringify(record, null, 2)
    );
    return {
      ok: true,
      message: `Opened signup flow for ${action.payload.serviceName}.`,
      artifactPath,
      preview: JSON.stringify(record, null, 2).slice(0, 400),
    };
  }

  const artifactPath = writeArtifact(
    stampFileName("unknown-action", "txt"),
    `Unknown action kind received: ${action.kind}`
  );

  return {
    ok: false,
    message: `Action kind "${action.kind}" is not supported.`,
    artifactPath,
  };
}

module.exports = {
  executeAction,
};
