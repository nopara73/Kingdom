const {
  beginActionRun,
  completeAction,
  getExecutionQueue,
  recordEvent,
  summarizeKingdomHealth,
  tickRuntime,
} = require("../../shared/kingdom/engine");
const { loadState, saveState } = require("../../shared/kingdom/persistence");
const { executeAction } = require("./tool-executor");

async function runWorkerTick(source = "daemon") {
  const state = loadState();
  const leaseId = `${source}-${Date.now()}`;

  tickRuntime(state, leaseId);

  const nextAction = getExecutionQueue(state)[0];

  if (nextAction) {
    beginActionRun(state, nextAction.id, leaseId);
    saveState(state);

    try {
      const result = await executeAction(nextAction, state);
      completeAction(state, nextAction.id, result);
    } catch (error) {
      completeAction(state, nextAction.id, {
        ok: false,
        message: error.message,
      });
    }
  } else {
    recordEvent(state, "worker-idle", "The worker found no queued actions.", {
      source,
    });
  }

  const saved = saveState(state);
  const health = summarizeKingdomHealth(saved);

  return {
    state: saved,
    health,
  };
}

module.exports = {
  runWorkerTick,
};
