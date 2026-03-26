const { runWorkerTick } = require("./ministry-runner");

const intervalMs = Number(process.env.KINGDOM_WORKER_INTERVAL_MS || 15000);
const runOnce = process.env.KINGDOM_WORKER_ONCE === "1";

async function executeTick(label) {
  try {
    const result = await runWorkerTick(label);
    console.log(
      `[worker] cycle complete | active=${result.health.activeMissions} | queued=${result.health.queuedActions} | held=${result.health.heldActions}`
    );
  } catch (error) {
    console.error("[worker] cycle failed", error);
  }
}

if (runOnce) {
  executeTick("single-shot").finally(() => process.exit(0));
} else {
  executeTick("boot");
  setInterval(() => {
    executeTick("interval");
  }, intervalMs);
}
