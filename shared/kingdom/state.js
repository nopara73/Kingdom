const crypto = require("crypto");
const { getSeedIdentity, getToolCatalog, seedOffices } = require("./roles");

function makeId(prefix) {
  return `${prefix}-${crypto.randomUUID()}`;
}

function createInitialState() {
  const now = new Date().toISOString();

  return {
    schemaVersion: 2,
    createdAt: now,
    lastUpdated: now,
    kingdom: {
      name: "Kingdom",
      objective: "Increase the economic output of the kingdom through autonomous work.",
      runtimeShape: "general-runtime",
      shell: "electron",
      topology: "desktop-plus-cloud",
    },
    runtime: {
      status: "ready",
      eventSequence: 0,
      lastWorkerTickAt: null,
      lastHandReplyAt: now,
      activeLeaseId: null,
      streamLabel: "The realm is awake.",
    },
    policy: {
      bootstrapMode: "free-only",
      allowPersonalAccounts: false,
      guardedSpendUsd: 0,
      canInstallTools: true,
      canCreateKingdomAccounts: true,
    },
    treasury: {
      earnedUsd: 0,
      spentUsd: 0,
      approvedSpendUsd: 0,
      pendingSpendUsd: 0,
      currency: "USD",
      heldActionIds: [],
    },
    sovereign: {
      title: "The King",
      supervisionMode: "hand-and-council",
    },
    offices: seedOffices(now),
    identities: [getSeedIdentity(now)],
    tools: getToolCatalog(now),
    missions: [],
    actions: [],
    knowledge: {
      evidence: [],
      artifacts: [],
    },
    conversations: {
      handThread: [
        {
          id: makeId("msg"),
          channel: "hand",
          author: "hand",
          officeId: "hand",
          createdAt: now,
          content:
            "Your Grace, the realm now waits for live commands. Speak to me, and I will raise missions, appoint offices, and move real work through the kingdom's tools.",
        },
      ],
      councilSessions: [],
    },
    activity: [],
  };
}

function mergeRoot(seed, state) {
  return {
    ...seed,
    ...state,
    kingdom: { ...seed.kingdom, ...(state.kingdom || {}) },
    runtime: { ...seed.runtime, ...(state.runtime || {}) },
    policy: { ...seed.policy, ...(state.policy || {}) },
    treasury: { ...seed.treasury, ...(state.treasury || {}) },
    sovereign: { ...seed.sovereign, ...(state.sovereign || {}) },
    knowledge: { ...seed.knowledge, ...(state.knowledge || {}) },
    conversations: {
      ...seed.conversations,
      ...(state.conversations || {}),
      handThread: Array.isArray(state.conversations?.handThread)
        ? state.conversations.handThread
        : seed.conversations.handThread,
      councilSessions: Array.isArray(state.conversations?.councilSessions)
        ? state.conversations.councilSessions
        : seed.conversations.councilSessions,
    },
    offices: Array.isArray(state.offices) ? state.offices : seed.offices,
    identities: Array.isArray(state.identities) ? state.identities : seed.identities,
    tools: Array.isArray(state.tools) ? state.tools : seed.tools,
    missions: Array.isArray(state.missions) ? state.missions : seed.missions,
    actions: Array.isArray(state.actions) ? state.actions : seed.actions,
    activity: Array.isArray(state.activity) ? state.activity : seed.activity,
  };
}

function ensureStateShape(state) {
  const seed = createInitialState();

  if (!state || state.schemaVersion !== 2) {
    return seed;
  }

  const merged = mergeRoot(seed, state);
  merged.knowledge.evidence = Array.isArray(state.knowledge?.evidence)
    ? state.knowledge.evidence
    : seed.knowledge.evidence;
  merged.knowledge.artifacts = Array.isArray(state.knowledge?.artifacts)
    ? state.knowledge.artifacts
    : seed.knowledge.artifacts;
  merged.runtime.streamLabel =
    merged.runtime.streamLabel || "The realm is awake and awaiting command.";
  merged.treasury.heldActionIds = Array.isArray(merged.treasury.heldActionIds)
    ? merged.treasury.heldActionIds
    : [];

  return merged;
}

module.exports = {
  createInitialState,
  ensureStateShape,
};
