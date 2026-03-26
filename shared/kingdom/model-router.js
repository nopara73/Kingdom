const { buildOfficeIndex } = require("./roles");

function getProviderCatalog() {
  return {
    local: {
      name: "Local Runtime",
      available: true,
      strength: "rule-driven planning and direct tool orchestration",
      envKey: null,
    },
    openai: {
      name: "OpenAI",
      available: Boolean(process.env.OPENAI_API_KEY),
      strength: "coding and tool use",
      envKey: "OPENAI_API_KEY",
    },
    anthropic: {
      name: "Anthropic",
      available: Boolean(process.env.ANTHROPIC_API_KEY),
      strength: "reasoning and synthesis",
      envKey: "ANTHROPIC_API_KEY",
    },
    google: {
      name: "Google",
      available: Boolean(process.env.GOOGLE_API_KEY),
      strength: "search-heavy tasks and broad context",
      envKey: "GOOGLE_API_KEY",
    },
  };
}

function routeTask(state, { officeId, taskType }) {
  const officeIndex = buildOfficeIndex(state.offices || []);
  const office = officeIndex[officeId] || officeIndex.hand;
  const providers = getProviderCatalog();
  const preferred = office?.providerBias;
  const primaryProvider = preferred && providers[preferred]?.available ? preferred : "local";

  return {
    officeId,
    officeTitle: office?.title || "Unassigned Office",
    taskType,
    primaryProvider,
    rationale:
      primaryProvider === "local"
        ? "No external provider is configured yet, so the kingdom remains in local orchestration mode."
        : `${office.title} is routed to ${providers[primaryProvider].name} for ${providers[primaryProvider].strength}.`,
  };
}

function summarizeRouting(state) {
  const providers = getProviderCatalog();
  const routedActions = (state.actions || [])
    .filter((action) => action.status === "queued" || action.status === "running")
    .map((action) => routeTask(state, { officeId: action.officeId, taskType: action.kind }));

  const providerLoad = routedActions.reduce((acc, action) => {
    acc[action.primaryProvider] = (acc[action.primaryProvider] || 0) + 1;
    return acc;
  }, {});

  return {
    strategy: "availability-aware-routing",
    providers,
    routedActions,
    providerLoad,
  };
}

module.exports = {
  getProviderCatalog,
  routeTask,
  summarizeRouting,
};
