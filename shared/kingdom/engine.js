const crypto = require("crypto");
const path = require("path");
const { buildOfficeIndex, createDynamicOffice, mapKeywordToDomain } = require("./roles");
const { routeTask } = require("./model-router");

function makeId(prefix) {
  return `${prefix}-${crypto.randomUUID()}`;
}

function now() {
  return new Date().toISOString();
}

function trimList(list, limit) {
  return list.slice(0, limit);
}

function recordEvent(state, type, title, detail = {}) {
  const event = {
    id: makeId("event"),
    sequence: (state.runtime.eventSequence || 0) + 1,
    type,
    title,
    detail,
    createdAt: now(),
  };

  state.runtime.eventSequence = event.sequence;
  state.activity.unshift(event);
  state.activity = trimList(state.activity, 120);
  state._pendingEvents = Array.isArray(state._pendingEvents) ? state._pendingEvents : [];
  state._pendingEvents.push(event);
  state.runtime.streamLabel = title;

  return event;
}

function pushHandMessage(state, author, content, officeId = "hand", missionId = null) {
  const message = {
    id: makeId("msg"),
    channel: "hand",
    author,
    officeId,
    missionId,
    createdAt: now(),
    content,
  };

  state.conversations.handThread.push(message);
  state.conversations.handThread = state.conversations.handThread.slice(-200);
  return message;
}

function ensureOfficeForDomain(state, domain) {
  const existing = state.offices.find((office) => office.domain === domain);
  if (existing) {
    return existing;
  }

  const office = createDynamicOffice(domain, now());
  state.offices.push(office);
  recordEvent(state, "office-created", `${office.title} was raised by the Hand.`, {
    officeId: office.id,
    domain,
  });
  return office;
}

function deriveMissionTitle(text) {
  const compact = text.replace(/\s+/g, " ").trim();
  if (!compact) {
    return "Unspoken royal command";
  }
  return compact.length > 72 ? `${compact.slice(0, 69)}...` : compact;
}

function parseCommands(text) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const commands = [];

  lines.forEach((line) => {
    const lower = line.toLowerCase();
    let match = null;

    if ((match = line.match(/^run\s+(.+)$/i))) {
      commands.push({
        kind: "shell-command",
        title: "Run shell command",
        payload: {
          command: match[1],
          cwd: process.cwd(),
        },
      });
      return;
    }

    if ((match = line.match(/^open\s+(https?:\/\/\S+)$/i))) {
      commands.push({
        kind: "browser-open",
        title: "Open browser destination",
        payload: {
          url: match[1],
        },
      });
      return;
    }

    if ((match = line.match(/^fetch\s+(https?:\/\/\S+)$/i))) {
      commands.push({
        kind: "http-request",
        title: "Fetch remote resource",
        payload: {
          url: match[1],
          method: "GET",
        },
      });
      return;
    }

    if ((match = line.match(/^download\s+(https?:\/\/\S+)\s+to\s+(.+)$/i))) {
      commands.push({
        kind: "download-file",
        title: "Download remote file",
        payload: {
          url: match[1],
          destinationPath: match[2].trim(),
        },
      });
      return;
    }

    if ((match = line.match(/^write\s+(.+?)\s*::\s*(.+)$/i))) {
      commands.push({
        kind: "write-file",
        title: "Write file contents",
        payload: {
          targetPath: match[1].trim(),
          content: match[2],
        },
      });
      return;
    }

    if ((match = line.match(/^append\s+(.+?)\s*::\s*(.+)$/i))) {
      commands.push({
        kind: "append-file",
        title: "Append file contents",
        payload: {
          targetPath: match[1].trim(),
          content: match[2],
        },
      });
      return;
    }

    if ((match = line.match(/^create identity\s+(.+)$/i))) {
      commands.push({
        kind: "create-identity",
        title: "Create kingdom identity",
        payload: {
          name: match[1].trim(),
        },
      });
      return;
    }

    if ((match = line.match(/^bootstrap account\s+(.+?)\s+at\s+(https?:\/\/\S+)$/i))) {
      commands.push({
        kind: "open-signup",
        title: "Open account bootstrap flow",
        payload: {
          serviceName: match[1].trim(),
          signupUrl: match[2],
        },
      });
      return;
    }

    if (lower.includes("council")) {
      commands.push({
        kind: "summon-council",
        title: "Summon the council",
        payload: {},
      });
    }
  });

  return commands;
}

function createMission(state, values) {
  const mission = {
    id: makeId("mission"),
    title: values.title,
    objective: values.objective,
    status: values.status || "planning",
    source: values.source || "royal-command",
    officeIds: values.officeIds || ["hand"],
    actionIds: [],
    evidenceIds: [],
    notes: values.notes || [],
    createdAt: now(),
    updatedAt: now(),
  };

  state.missions.unshift(mission);
  state.missions = trimList(state.missions, 100);
  recordEvent(state, "mission-created", `Mission raised: ${mission.title}`, {
    missionId: mission.id,
    offices: mission.officeIds,
  });
  return mission;
}

function enqueueAction(state, actionValues) {
  const estimatedCostUsd = Number(actionValues.estimatedCostUsd || 0);
  const requiresApproval =
    estimatedCostUsd > Number(state.policy.guardedSpendUsd || 0) ||
    (state.policy.bootstrapMode === "free-only" && estimatedCostUsd > 0);
  const createdAt = now();

  const action = {
    id: makeId("action"),
    missionId: actionValues.missionId,
    officeId: actionValues.officeId,
    kind: actionValues.kind,
    title: actionValues.title,
    payload: actionValues.payload || {},
    estimatedCostUsd,
    status: requiresApproval ? "held" : "queued",
    provider: routeTask(state, { officeId: actionValues.officeId, taskType: actionValues.kind }).primaryProvider,
    createdAt,
    updatedAt: createdAt,
  };

  state.actions.push(action);

  if (requiresApproval) {
    state.treasury.heldActionIds.unshift(action.id);
    state.treasury.heldActionIds = trimList(state.treasury.heldActionIds, 50);
    state.treasury.pendingSpendUsd = Number((state.treasury.pendingSpendUsd + estimatedCostUsd).toFixed(2));
    recordEvent(state, "action-held", `Guarded spend held action: ${action.title}`, {
      actionId: action.id,
      estimatedCostUsd,
    });
  } else {
    recordEvent(state, "action-queued", `Queued action: ${action.title}`, {
      actionId: action.id,
      missionId: action.missionId,
      kind: action.kind,
    });
  }

  const mission = state.missions.find((item) => item.id === actionValues.missionId);
  if (mission) {
    mission.actionIds.push(action.id);
    mission.updatedAt = createdAt;
    if (mission.status === "planning") {
      mission.status = "ready";
    }
  }

  return action;
}

function buildHandReply(state, mission, commands, dynamicOffices) {
  const queued = state.actions.filter((action) => action.missionId === mission.id);
  const held = queued.filter((action) => action.status === "held");

  const officeTitles = mission.officeIds
    .map((officeId) => state.offices.find((office) => office.id === officeId))
    .filter(Boolean)
    .map((office) => office.title);

  const responseParts = [
    `Your Grace, I have raised "${mission.title}" under ${officeTitles.join(", ")}.`,
  ];

  if (commands.length > 0) {
    responseParts.push(
      `I translated your order into ${queued.length} executable action${queued.length === 1 ? "" : "s"}.`
    );
  } else {
    responseParts.push(
      "Your order is strategic rather than mechanical, so I have created a mission but no direct tool actions yet."
    );
  }

  if (dynamicOffices.length > 0) {
    responseParts.push(
      `I also raised ${dynamicOffices.map((office) => office.title).join(", ")} to cover domains the original council did not yet own.`
    );
  }

  if (held.length > 0) {
    responseParts.push(
      `Some actions are held because the kingdom is still in free-tier bootstrap mode and they imply spend. Convene the council or approve them explicitly if you wish to break that rule.`
    );
  }

  if (queued.length === 0) {
    responseParts.push("Name a concrete surface to act on, or summon the council and I will frame the decision before the throne.");
  }

  return responseParts.join(" ");
}

function receiveRoyalMessage(state, text) {
  const cleaned = String(text || "").trim();
  if (!cleaned) {
    throw new Error("The Hand cannot act on an empty royal command.");
  }

  pushHandMessage(state, "king", cleaned, "hand", null);

  const domains = mapKeywordToDomain(cleaned);
  const dynamicOffices = [];
  const officeIds = ["hand"];

  domains.forEach((domain) => {
    const office = ensureOfficeForDomain(state, domain);
    officeIds.push(office.id);
    if (office.kind === "dynamic") {
      dynamicOffices.push(office);
    }
  });

  const mission = createMission(state, {
    title: deriveMissionTitle(cleaned),
    objective: cleaned,
    officeIds: [...new Set(officeIds)],
    notes: [{ at: now(), text: "Mission raised from the Hand conversation." }],
  });

  const commands = parseCommands(cleaned);
  const summonCouncil = commands.some((command) => command.kind === "summon-council");

  commands
    .filter((command) => command.kind !== "summon-council")
    .forEach((command) => {
      const ownerOfficeId =
        mission.officeIds.find((officeId) => {
          const office = state.offices.find((item) => item.id === officeId);
          if (!office) {
            return false;
          }
          if (command.kind === "shell-command" || command.kind === "download-file" || command.kind === "write-file") {
            return office.domain === "operations" || office.domain === "engineering";
          }
          if (command.kind === "http-request" || command.kind === "browser-open") {
            return office.domain === "intelligence" || office.domain === "research";
          }
          if (command.kind === "create-identity" || command.kind === "open-signup") {
            return office.domain === "identity";
          }
          return office.domain === "operations";
        }) || "hand";

      enqueueAction(state, {
        missionId: mission.id,
        officeId: ownerOfficeId,
        kind: command.kind,
        title: command.title,
        payload: command.payload,
        estimatedCostUsd: command.kind === "open-signup" ? 5 : 0,
      });
    });

  const reply = buildHandReply(state, mission, commands, dynamicOffices);
  pushHandMessage(state, "hand", reply, "hand", mission.id);
  state.runtime.lastHandReplyAt = now();
  recordEvent(state, "hand-reply", "The Hand answered the throne.", {
    missionId: mission.id,
  });

  if (summonCouncil) {
    conveneCouncil(state, { missionId: mission.id, reason: "Requested by the king." });
  }

  return { mission };
}

function summarizeMissionState(state, mission) {
  const actions = state.actions.filter((action) => action.missionId === mission.id);
  return {
    totalActions: actions.length,
    queued: actions.filter((action) => action.status === "queued").length,
    running: actions.filter((action) => action.status === "running").length,
    completed: actions.filter((action) => action.status === "completed").length,
    failed: actions.filter((action) => action.status === "failed").length,
    held: actions.filter((action) => action.status === "held").length,
  };
}

function buildOfficeArgument(state, mission, office, summary) {
  const objective = mission.objective;
  const held = summary.held;

  if (office.domain === "finance") {
    return {
      focus: "Treasury",
      content:
        held > 0
          ? "The treasury reports that part of this mission would break the free-tier doctrine. Paid steps should remain held unless the king explicitly wants that boundary crossed."
          : "The treasury sees no immediate spend. The mission can move under free-tier constraints.",
    };
  }

  if (office.domain === "governance") {
    return {
      focus: "Policy",
      content:
        "The king's personal accounts remain sealed off. Any new outward presence should be created as a kingdom-owned identity, with clean provenance and an audit trail.",
    };
  }

  if (office.domain === "research" || office.domain === "intelligence") {
    return {
      focus: "Evidence",
      content:
        summary.totalActions === 0
          ? "There is not yet enough concrete execution in the plan. More instructions or reconnaissance will sharpen the mission."
          : `The mission objective is "${objective}". Intelligence can support the queued actions with outside evidence as they complete.`,
    };
  }

  if (office.domain === "operations" || office.domain === "engineering") {
    return {
      focus: "Execution",
      content:
        summary.totalActions === 0
          ? "There is no executable work yet. The Hand should either translate the mission into tool actions or hold council."
          : `The mission has ${summary.queued + summary.running} executable step(s) and ${summary.completed} completed result(s). The realm can proceed immediately.`,
    };
  }

  if (office.domain === "identity") {
    return {
      focus: "Identity",
      content:
        "If the mission touches the outside world, it should do so through a kingdom-owned brand or account, never through the king's private identities.",
    };
  }

  return {
    focus: "Mandate",
    content: `${office.title} advises that the mission remain aligned with its stated objective: ${objective}`,
  };
}

function buildCouncilOptions(state, mission, summary) {
  if (summary.held > 0) {
    return [
      {
        id: "free-path",
        label: "Preserve the free path",
        description: "Discard guarded actions and continue only with zero-cost execution.",
        effect: { type: "preserve-free-path" },
      },
      {
        id: "approve-guarded",
        label: "Approve guarded spend",
        description: "Release held actions even though the bootstrap doctrine forbids paid moves by default.",
        effect: { type: "approve-held-actions" },
      },
      {
        id: "identity-first",
        label: "Raise a new identity first",
        description: "Create a kingdom-owned identity and revisit the held steps under cleaner ownership.",
        effect: { type: "create-identity-track" },
      },
    ];
  }

  if (summary.totalActions === 0) {
    return [
      {
        id: "delegate-discovery",
        label: "Delegate discovery",
        description: "Appoint offices and gather concrete inputs before acting.",
        effect: { type: "delegate-discovery" },
      },
      {
        id: "keep-planning",
        label: "Hold for sharper orders",
        description: "Do not execute yet; wait for a more tactical command from the king.",
        effect: { type: "hold-mission" },
      },
    ];
  }

  return [
    {
      id: "execute-plan",
      label: "Execute the plan",
      description: "Allow the realm to continue with queued actions and ongoing evidence gathering.",
      effect: { type: "execute-plan" },
    },
    {
      id: "split-mission",
      label: "Split the mission",
      description: "Break the work into separate research and execution tracks.",
      effect: { type: "split-mission" },
    },
    {
      id: "hold-mission",
      label: "Hold the mission",
      description: "Pause further execution until the king issues new direction.",
      effect: { type: "hold-mission" },
    },
  ];
}

function conveneCouncil(state, options = {}) {
  const mission =
    state.missions.find((item) => item.id === options.missionId) ||
    state.missions.find((item) => item.status === "ready" || item.status === "planning" || item.status === "active");

  if (!mission) {
    throw new Error("There is no mission ready for the council.");
  }

  const officeIndex = buildOfficeIndex(state.offices);
  const participantIds = [...new Set(["hand", "coin", "laws", "maester", "ships", ...mission.officeIds])].filter(
    (officeId) => Boolean(officeIndex[officeId])
  );
  const summary = summarizeMissionState(state, mission);

  const transcript = participantIds.map((officeId) => {
    const office = officeIndex[officeId];
    const argument = buildOfficeArgument(state, mission, office, summary);

    return {
      id: makeId("speech"),
      officeId,
      speaker: office.seat,
      title: office.title,
      focus: argument.focus,
      content: argument.content,
      createdAt: now(),
    };
  });

  const session = {
    id: makeId("council"),
    missionId: mission.id,
    reason: options.reason || "The Hand requires deliberation.",
    status: "open",
    createdAt: now(),
    participants: participantIds,
    transcript,
    options: buildCouncilOptions(state, mission, summary),
  };

  state.conversations.councilSessions.unshift(session);
  state.conversations.councilSessions = trimList(state.conversations.councilSessions, 20);
  mission.status = "under-council";
  mission.updatedAt = now();

  recordEvent(state, "council-convened", `The Small Council assembled for "${mission.title}".`, {
    missionId: mission.id,
    sessionId: session.id,
  });

  pushHandMessage(
    state,
    "hand",
    `Your Grace, the council is assembled for "${mission.title}". Their live positions now stand before the throne.`,
    "hand",
    mission.id
  );

  return session;
}

function appendMissionNote(mission, text) {
  mission.notes.push({ at: now(), text });
  mission.notes = trimList(mission.notes, 50);
}

function applyCouncilDecision(state, sessionId, optionId) {
  const session = state.conversations.councilSessions.find((item) => item.id === sessionId);
  if (!session || session.status !== "open") {
    throw new Error("That council session is no longer open.");
  }

  const option = session.options.find((item) => item.id === optionId);
  if (!option) {
    throw new Error("The council does not recognize that choice.");
  }

  const mission = state.missions.find((item) => item.id === session.missionId);
  if (!mission) {
    throw new Error("The mission tied to this council can no longer be found.");
  }

  if (option.effect.type === "preserve-free-path") {
    state.actions
      .filter((action) => action.missionId === mission.id && action.status === "held")
      .forEach((action) => {
        action.status = "cancelled";
        action.updatedAt = now();
      });
    state.treasury.heldActionIds = state.treasury.heldActionIds.filter(
      (actionId) => !mission.actionIds.includes(actionId)
    );
    state.treasury.pendingSpendUsd = 0;
    mission.status = "ready";
    appendMissionNote(mission, "Council chose to preserve the free-tier path.");
  } else if (option.effect.type === "approve-held-actions") {
    state.actions
      .filter((action) => action.missionId === mission.id && action.status === "held")
      .forEach((action) => {
        action.status = "queued";
        action.updatedAt = now();
        state.treasury.approvedSpendUsd = Number((state.treasury.approvedSpendUsd + action.estimatedCostUsd).toFixed(2));
      });
    state.treasury.heldActionIds = state.treasury.heldActionIds.filter(
      (actionId) => !mission.actionIds.includes(actionId)
    );
    state.treasury.pendingSpendUsd = 0;
    mission.status = "ready";
    appendMissionNote(mission, "Council released guarded actions for execution.");
  } else if (option.effect.type === "create-identity-track") {
    enqueueAction(state, {
      missionId: mission.id,
      officeId: mission.officeIds.find((officeId) => {
        const office = state.offices.find((item) => item.id === officeId);
        return office?.domain === "identity";
      }) || "hand",
      kind: "create-identity",
      title: "Create kingdom operating identity",
      payload: {
        name: `House ${mission.title.replace(/[^a-z0-9]+/gi, " ").trim().slice(0, 24)}`,
      },
      estimatedCostUsd: 0,
    });
    mission.status = "ready";
    appendMissionNote(mission, "Council ordered identity creation before further outward action.");
  } else if (option.effect.type === "delegate-discovery") {
    enqueueAction(state, {
      missionId: mission.id,
      officeId: mission.officeIds[1] || "maester",
      kind: "write-file",
      title: "Write mission brief",
      payload: {
        targetPath: path.join(process.cwd(), "runtime", `mission-brief-${mission.id}.md`),
        content: `# ${mission.title}\n\n${mission.objective}\n`,
      },
      estimatedCostUsd: 0,
    });
    mission.status = "ready";
    appendMissionNote(mission, "Council ordered a discovery brief.");
  } else if (option.effect.type === "split-mission") {
    mission.status = "active";
    appendMissionNote(mission, "Council advised splitting this work into research and execution tracks.");
    createMission(state, {
      title: `${mission.title} - research track`,
      objective: `Gather evidence for: ${mission.objective}`,
      officeIds: mission.officeIds.filter((officeId) => {
        const office = state.offices.find((item) => item.id === officeId);
        return office && (office.domain === "research" || office.domain === "intelligence");
      }),
      notes: [{ at: now(), text: `Raised from council session ${session.id}.` }],
    });
  } else if (option.effect.type === "hold-mission") {
    mission.status = "holding";
    appendMissionNote(mission, "Council placed the mission on hold pending further royal direction.");
  } else {
    mission.status = "active";
    appendMissionNote(mission, "Council authorized execution.");
  }

  session.status = "closed";
  session.closedAt = now();
  session.decision = {
    optionId: option.id,
    label: option.label,
    decidedAt: now(),
  };

  recordEvent(state, "council-judgment", `The king chose "${option.label}".`, {
    sessionId: session.id,
    missionId: mission.id,
  });

  pushHandMessage(
    state,
    "hand",
    `The council's will is now settled: "${option.label}". I have updated "${mission.title}" accordingly.`,
    "hand",
    mission.id
  );

  return session;
}

function approveAction(state, actionId) {
  const action = state.actions.find((item) => item.id === actionId);
  if (!action) {
    throw new Error("That action cannot be found.");
  }

  if (action.status !== "held") {
    return action;
  }

  action.status = "queued";
  action.updatedAt = now();
  state.treasury.approvedSpendUsd = Number((state.treasury.approvedSpendUsd + action.estimatedCostUsd).toFixed(2));
  state.treasury.pendingSpendUsd = Number(Math.max(0, state.treasury.pendingSpendUsd - action.estimatedCostUsd).toFixed(2));
  state.treasury.heldActionIds = state.treasury.heldActionIds.filter((id) => id !== actionId);

  recordEvent(state, "action-approved", `The king released "${action.title}" for execution.`, {
    actionId,
  });

  return action;
}

function rejectAction(state, actionId) {
  const action = state.actions.find((item) => item.id === actionId);
  if (!action) {
    throw new Error("That action cannot be found.");
  }

  action.status = "cancelled";
  action.updatedAt = now();
  state.treasury.pendingSpendUsd = Number(Math.max(0, state.treasury.pendingSpendUsd - action.estimatedCostUsd).toFixed(2));
  state.treasury.heldActionIds = state.treasury.heldActionIds.filter((id) => id !== actionId);

  recordEvent(state, "action-rejected", `The king rejected "${action.title}".`, {
    actionId,
  });

  return action;
}

function beginActionRun(state, actionId, leaseId) {
  const action = state.actions.find((item) => item.id === actionId);
  if (!action || action.status !== "queued") {
    return null;
  }

  action.status = "running";
  action.updatedAt = now();
  action.leaseId = leaseId;
  recordEvent(state, "action-started", `Action started: ${action.title}`, {
    actionId,
    kind: action.kind,
  });
  return action;
}

function createEvidence(state, values) {
  const evidence = {
    id: makeId("evidence"),
    missionId: values.missionId || null,
    actionId: values.actionId || null,
    type: values.type,
    title: values.title,
    summary: values.summary,
    path: values.path || null,
    preview: values.preview || "",
    createdAt: now(),
  };

  state.knowledge.evidence.unshift(evidence);
  state.knowledge.evidence = trimList(state.knowledge.evidence, 120);

  if (values.missionId) {
    const mission = state.missions.find((item) => item.id === values.missionId);
    if (mission) {
      mission.evidenceIds.push(evidence.id);
      mission.updatedAt = now();
    }
  }

  return evidence;
}

function completeAction(state, actionId, result) {
  const action = state.actions.find((item) => item.id === actionId);
  if (!action) {
    throw new Error("Action not found.");
  }

  action.status = result.ok ? "completed" : "failed";
  action.updatedAt = now();
  action.result = {
    ok: result.ok,
    summary: result.message,
    artifactPath: result.artifactPath || null,
  };

  if (result.ok && action.estimatedCostUsd > 0) {
    state.treasury.spentUsd = Number((state.treasury.spentUsd + action.estimatedCostUsd).toFixed(2));
  }

  if (result.artifactPath) {
    state.knowledge.artifacts.unshift({
      id: makeId("artifact"),
      actionId,
      missionId: action.missionId,
      title: action.title,
      path: result.artifactPath,
      createdAt: now(),
    });
    state.knowledge.artifacts = trimList(state.knowledge.artifacts, 120);
  }

  createEvidence(state, {
    missionId: action.missionId,
    actionId,
    type: result.ok ? "execution-result" : "execution-failure",
    title: action.title,
    summary: result.message,
    path: result.artifactPath || null,
    preview: result.preview || "",
  });

  const mission = state.missions.find((item) => item.id === action.missionId);
  if (mission) {
    const missionActions = state.actions.filter((item) => item.missionId === mission.id);
    const remainingQueued = missionActions.some((item) => item.status === "queued" || item.status === "running");
    const anyFailed = missionActions.some((item) => item.status === "failed");
    mission.status = remainingQueued ? "active" : anyFailed ? "attention" : "completed";
    mission.updatedAt = now();
    appendMissionNote(mission, result.message);
  }

  recordEvent(
    state,
    result.ok ? "action-completed" : "action-failed",
    `${result.ok ? "Completed" : "Failed"}: ${action.title}`,
    {
      actionId,
      missionId: action.missionId,
    }
  );

  return action;
}

function getExecutionQueue(state) {
  return state.actions.filter((action) => action.status === "queued");
}

function tickRuntime(state, leaseId) {
  state.runtime.lastWorkerTickAt = now();
  state.runtime.activeLeaseId = leaseId;

  const readyMissionCount = state.missions.filter((mission) => mission.status === "ready" || mission.status === "active")
    .length;
  recordEvent(state, "runtime-tick", `The kingdom cycled with ${readyMissionCount} live mission(s).`, {
    readyMissionCount,
    queuedActions: getExecutionQueue(state).length,
  });
}

function summarizeKingdomHealth(state) {
  return {
    totalMissions: state.missions.length,
    activeMissions: state.missions.filter((mission) => mission.status === "ready" || mission.status === "active")
      .length,
    councilSessionsOpen: state.conversations.councilSessions.filter((session) => session.status === "open").length,
    queuedActions: state.actions.filter((action) => action.status === "queued").length,
    runningActions: state.actions.filter((action) => action.status === "running").length,
    heldActions: state.actions.filter((action) => action.status === "held").length,
    completedActions: state.actions.filter((action) => action.status === "completed").length,
    failedActions: state.actions.filter((action) => action.status === "failed").length,
    identities: state.identities.length,
    earnedUsd: state.treasury.earnedUsd,
    spentUsd: state.treasury.spentUsd,
    pendingSpendUsd: state.treasury.pendingSpendUsd,
  };
}

module.exports = {
  approveAction,
  applyCouncilDecision,
  beginActionRun,
  completeAction,
  conveneCouncil,
  createEvidence,
  createMission,
  enqueueAction,
  getExecutionQueue,
  pushHandMessage,
  receiveRoyalMessage,
  recordEvent,
  rejectAction,
  summarizeKingdomHealth,
  tickRuntime,
};
