const { loadState, saveState } = require("../shared/kingdom/persistence");
const {
  approveAction,
  applyCouncilDecision,
  conveneCouncil,
  receiveRoyalMessage,
} = require("../shared/kingdom/engine");
const { runWorkerTick } = require("../cloud/workers/ministry-runner");

async function main() {
  const state = loadState();
  const missionResult = receiveRoyalMessage(
    state,
    [
      "Create identity House Smoke",
      "write runtime/smoke.txt :: the realm obeys",
      "run node -e \"console.log('kingdom-smoke')\"",
      "council",
    ].join("\n")
  );
  saveState(state);

  const afterMessage = loadState();
  const session = afterMessage.conversations.councilSessions.find((item) => item.status === "open");
  if (session) {
    applyCouncilDecision(afterMessage, session.id, session.options[0].id);
  } else {
    conveneCouncil(afterMessage, { missionId: missionResult.mission.id, reason: "Smoke test council." });
    const freshSession = afterMessage.conversations.councilSessions.find((item) => item.status === "open");
    if (freshSession) {
      applyCouncilDecision(afterMessage, freshSession.id, freshSession.options[0].id);
    }
  }
  saveState(afterMessage);

  const heldAction = loadState().actions.find((action) => action.status === "held");
  if (heldAction) {
    const staged = loadState();
    approveAction(staged, heldAction.id);
    saveState(staged);
  }

  await runWorkerTick("smoke-1");
  const result = await runWorkerTick("smoke-2");
  const health = result.health;

  if (health.totalMissions < 1 || health.completedActions < 1) {
    throw new Error("Smoke test failed because the runtime did not complete real work.");
  }

  console.log(
    `[smoke] kingdom healthy | missions=${health.totalMissions} | completed=${health.completedActions} | identities=${health.identities}`
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
