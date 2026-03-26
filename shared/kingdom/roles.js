const crypto = require("crypto");

function makeId(prefix) {
  return `${prefix}-${crypto.randomUUID()}`;
}

function createSeedOffice(now, values) {
  return {
    id: values.id,
    title: values.title,
    seat: values.seat,
    domain: values.domain,
    mandate: values.mandate,
    incentives: values.incentives,
    parentOfficeId: null,
    status: "active",
    kind: "seed",
    providerBias: values.providerBias,
    createdAt: now,
    updatedAt: now,
  };
}

function seedOffices(now = new Date().toISOString()) {
  return [
    createSeedOffice(now, {
      id: "hand",
      title: "Hand of the King",
      seat: "Tyrion Lannister",
      domain: "command",
      mandate: "Interpret the king's will, turn it into missions, and keep the realm moving.",
      incentives: ["clarity", "delegation", "decisive execution"],
      providerBias: "anthropic",
    }),
    createSeedOffice(now, {
      id: "coin",
      title: "Master of Coin",
      seat: "Petyr Baelish",
      domain: "finance",
      mandate: "Track spend, defend the treasury, and seek compounding revenue.",
      incentives: ["margin", "liquidity", "measured risk"],
      providerBias: "openai",
    }),
    createSeedOffice(now, {
      id: "whispers",
      title: "Master of Whisperers",
      seat: "Lord Varys",
      domain: "intelligence",
      mandate: "Collect signals, leads, and outside information for the realm.",
      incentives: ["speed", "coverage", "surprise"],
      providerBias: "google",
    }),
    createSeedOffice(now, {
      id: "laws",
      title: "Master of Laws",
      seat: "Renly Baratheon",
      domain: "governance",
      mandate: "Enforce policy, guardrails, and ownership boundaries.",
      incentives: ["order", "compliance", "clear approvals"],
      providerBias: "anthropic",
    }),
    createSeedOffice(now, {
      id: "maester",
      title: "Grand Maester",
      seat: "Grand Maester Pycelle",
      domain: "research",
      mandate: "Preserve knowledge, explain evidence, and support difficult decisions.",
      incentives: ["accuracy", "memory", "synthesis"],
      providerBias: "anthropic",
    }),
    createSeedOffice(now, {
      id: "ships",
      title: "Master of Ships",
      seat: "Stannis Baratheon",
      domain: "operations",
      mandate: "Translate plans into concrete execution across tools and missions.",
      incentives: ["throughput", "reliability", "completion"],
      providerBias: "openai",
    }),
  ];
}

function getToolCatalog(now = new Date().toISOString()) {
  return [
    {
      id: "tool-shell",
      title: "Command Line",
      capability: "shell-command",
      status: "enabled",
      ownership: "kingdom",
      createdAt: now,
    },
    {
      id: "tool-browser",
      title: "Browser Launcher",
      capability: "browser-open",
      status: "enabled",
      ownership: "kingdom",
      createdAt: now,
    },
    {
      id: "tool-http",
      title: "Web Client",
      capability: "http-request",
      status: "enabled",
      ownership: "kingdom",
      createdAt: now,
    },
    {
      id: "tool-download",
      title: "Downloader",
      capability: "download-file",
      status: "enabled",
      ownership: "kingdom",
      createdAt: now,
    },
    {
      id: "tool-files",
      title: "Scribes of the Realm",
      capability: "file-write",
      status: "enabled",
      ownership: "kingdom",
      createdAt: now,
    },
  ];
}

function getSeedIdentity(now = new Date().toISOString()) {
  return {
    id: "identity-crown",
    name: "The Crown",
    type: "primary",
    ownership: "kingdom",
    status: "active",
    channels: [],
    accounts: [],
    createdAt: now,
    updatedAt: now,
  };
}

function mapKeywordToDomain(text) {
  const lower = text.toLowerCase();
  const mappings = [
    ["engineer", "engineering"],
    ["code", "engineering"],
    ["build", "engineering"],
    ["ship", "operations"],
    ["deploy", "operations"],
    ["research", "research"],
    ["investigate", "research"],
    ["market", "intelligence"],
    ["lead", "intelligence"],
    ["outreach", "outreach"],
    ["email", "outreach"],
    ["sales", "finance"],
    ["budget", "finance"],
    ["brand", "identity"],
    ["identity", "identity"],
    ["account", "identity"],
    ["policy", "governance"],
    ["law", "governance"],
  ];

  const domains = new Set();

  mappings.forEach(([keyword, domain]) => {
    if (lower.includes(keyword)) {
      domains.add(domain);
    }
  });

  if (domains.size === 0) {
    domains.add("operations");
    domains.add("research");
  }

  return [...domains];
}

function createDynamicOffice(domain, now = new Date().toISOString()) {
  const titles = {
    engineering: {
      title: "Master of Artifice",
      seat: "A newly raised artificer",
      mandate: "Build systems, code, and technical infrastructure for the realm.",
      incentives: ["ship working software", "reduce toil", "increase leverage"],
      providerBias: "openai",
    },
    outreach: {
      title: "Master of Ravens",
      seat: "A newly raised ravenmaster",
      mandate: "Carry the kingdom's words outward through outreach and follow-up.",
      incentives: ["response rate", "clarity", "high-intent contact"],
      providerBias: "google",
    },
    identity: {
      title: "Keeper of Seals",
      seat: "A newly raised sealkeeper",
      mandate: "Create and track kingdom-owned identities, brands, and accounts.",
      incentives: ["ownership", "durability", "clean separation from the king"],
      providerBias: "anthropic",
    },
    operations: {
      title: "Master of Works",
      seat: "A newly raised taskmaster",
      mandate: "Coordinate cross-tool execution and operational follow-through.",
      incentives: ["completion", "scheduling", "reliability"],
      providerBias: "openai",
    },
    research: {
      title: "Under-Maester",
      seat: "A newly raised scholar",
      mandate: "Run targeted investigations and prepare evidence.",
      incentives: ["evidence quality", "breadth", "accuracy"],
      providerBias: "anthropic",
    },
    intelligence: {
      title: "Captain of Little Birds",
      seat: "A newly raised whisperer",
      mandate: "Find outside signals, leads, and opportunities quickly.",
      incentives: ["timing", "discovery", "signal quality"],
      providerBias: "google",
    },
    finance: {
      title: "Deputy of Coin",
      seat: "A newly raised bookkeeper",
      mandate: "Measure results, track spend, and surface profitable lines.",
      incentives: ["cash discipline", "profitability", "pricing"],
      providerBias: "openai",
    },
    governance: {
      title: "Steward of Charters",
      seat: "A newly raised steward",
      mandate: "Write policies and keep the realm operating within guardrails.",
      incentives: ["clear rules", "safe execution", "traceability"],
      providerBias: "anthropic",
    },
  };

  const template = titles[domain] || {
    title: `Steward of ${domain[0].toUpperCase()}${domain.slice(1)}`,
    seat: "A newly raised steward",
    mandate: `Own the ${domain} concerns of the realm.`,
    incentives: ["output", "clarity", "follow-through"],
    providerBias: "anthropic",
  };

  return {
    id: makeId("office"),
    title: template.title,
    seat: template.seat,
    domain,
    mandate: template.mandate,
    incentives: template.incentives,
    parentOfficeId: "hand",
    status: "active",
    kind: "dynamic",
    providerBias: template.providerBias,
    createdAt: now,
    updatedAt: now,
  };
}

function buildOfficeIndex(offices) {
  return Object.fromEntries(offices.map((office) => [office.id, office]));
}

module.exports = {
  buildOfficeIndex,
  createDynamicOffice,
  getSeedIdentity,
  getToolCatalog,
  mapKeywordToDomain,
  seedOffices,
};
