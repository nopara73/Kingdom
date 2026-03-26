const express = require("express");
const {
  approveAction,
  applyCouncilDecision,
  conveneCouncil,
  receiveRoyalMessage,
  rejectAction,
  summarizeKingdomHealth,
} = require("../../shared/kingdom/engine");
const { summarizeRouting } = require("../../shared/kingdom/model-router");
const { artifactDir, loadEvents, loadState, saveState } = require("../../shared/kingdom/persistence");
const { runWorkerTick } = require("../workers/ministry-runner");

const port = Number(process.env.KINGDOM_API_PORT || 4177);
const app = express();

app.use(express.json());
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  next();
});

function buildView(state) {
  const normalized = saveState(state);
  return {
    state: normalized,
    health: summarizeKingdomHealth(normalized),
    routing: summarizeRouting(normalized),
    shell: {
      artifactsPath: artifactDir,
      apiPort: port,
    },
  };
}

app.get("/health", (req, res) => {
  res.json({ ok: true, port });
});

app.get("/api/runtime/snapshot", (req, res) => {
  const state = loadState();
  res.json(buildView(state));
});

app.post("/api/council/convene", (req, res) => {
  const state = loadState();
  try {
    const session = conveneCouncil(state, {
      missionId: req.body?.missionId,
      reason: req.body?.reason,
    });
    res.json({
      session,
      ...buildView(state),
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post("/api/council/decision", (req, res) => {
  const state = loadState();

  try {
    const session = applyCouncilDecision(state, req.body?.sessionId, req.body?.optionId);
    res.json({
      session,
      ...buildView(state),
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post("/api/hand/message", (req, res) => {
  const state = loadState();
  const text = String(req.body?.text || "").trim();

  if (!text) {
    res.status(400).json({ error: "The Hand requires text from the king." });
    return;
  }

  try {
    const result = receiveRoyalMessage(state, text);
    res.json({
      mission: result.mission,
      ...buildView(state),
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post("/api/actions/:actionId/approve", (req, res) => {
  const state = loadState();
  try {
    approveAction(state, req.params.actionId);
    res.json(buildView(state));
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post("/api/actions/:actionId/reject", (req, res) => {
  const state = loadState();
  try {
    rejectAction(state, req.params.actionId);
    res.json(buildView(state));
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post("/api/runtime/tick", async (req, res) => {
  const result = await runWorkerTick("api");
  res.json(result);
});

app.get("/api/runtime/events", (req, res) => {
  const afterSequence = Number(req.query.after || 0);
  const limit = Number(req.query.limit || 100);
  res.json({
    events: loadEvents({ afterSequence, limit }),
  });
});

app.get("/api/runtime/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  let cursor = Number(req.query.after || 0);
  const pushEvents = () => {
    const events = loadEvents({ afterSequence: cursor, limit: 200 });
    events.forEach((event) => {
      cursor = event.sequence;
      res.write(`event: runtime\n`);
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    });
  };

  const heartbeat = setInterval(() => {
    pushEvents();
    res.write(`event: heartbeat\ndata: ${JSON.stringify({ at: new Date().toISOString() })}\n\n`);
  }, 1000);

  pushEvents();

  req.on("close", () => {
    clearInterval(heartbeat);
    res.end();
  });
});

app.listen(port, () => {
  console.log(`[api] kingdom control plane listening on http://127.0.0.1:${port}`);
});
