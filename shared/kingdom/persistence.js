const fs = require("fs");
const path = require("path");
const { createInitialState, ensureStateShape } = require("./state");

const rootDir = path.resolve(__dirname, "..", "..");
const runtimeDir = path.join(rootDir, "runtime");
const storeDir = path.join(runtimeDir, "store");
const artifactDir = path.join(runtimeDir, "artifacts");
const statePath = path.join(storeDir, "snapshot.json");
const eventLogPath = path.join(storeDir, "events.jsonl");

function ensureRuntime() {
  fs.mkdirSync(storeDir, { recursive: true });
  fs.mkdirSync(artifactDir, { recursive: true });
}

function stripEphemeral(state) {
  const clone = JSON.parse(JSON.stringify(state));
  delete clone._pendingEvents;
  return clone;
}

function loadState() {
  ensureRuntime();

  if (!fs.existsSync(statePath)) {
    const seed = createInitialState();
    saveState(seed);
    return seed;
  }

  const parsed = JSON.parse(fs.readFileSync(statePath, "utf8"));
  return ensureStateShape(parsed);
}

function saveState(state) {
  ensureRuntime();
  const normalized = ensureStateShape({
    ...state,
    lastUpdated: new Date().toISOString(),
  });
  const pendingEvents = Array.isArray(state._pendingEvents) ? state._pendingEvents : [];
  const persistable = stripEphemeral(normalized);

  fs.writeFileSync(statePath, JSON.stringify(persistable, null, 2));

  if (pendingEvents.length > 0) {
    const lines = pendingEvents.map((event) => `${JSON.stringify(event)}\n`).join("");
    fs.appendFileSync(eventLogPath, lines, "utf8");
  }

  return persistable;
}

function loadEvents(options = {}) {
  ensureRuntime();
  const afterSequence = Number(options.afterSequence || 0);
  const limit = Number(options.limit || 100);

  if (!fs.existsSync(eventLogPath)) {
    return [];
  }

  const lines = fs
    .readFileSync(eventLogPath, "utf8")
    .split(/\r?\n/)
    .filter(Boolean);

  const events = lines
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch (error) {
        return null;
      }
    })
    .filter(Boolean)
    .filter((event) => Number(event.sequence || 0) > afterSequence);

  return events.slice(-limit);
}

function writeArtifact(fileName, content) {
  ensureRuntime();
  const filePath = path.join(artifactDir, fileName);
  fs.writeFileSync(filePath, content, "utf8");
  return filePath;
}

module.exports = {
  artifactDir,
  eventLogPath,
  loadEvents,
  loadState,
  rootDir,
  runtimeDir,
  saveState,
  storeDir,
  statePath,
  writeArtifact,
};
