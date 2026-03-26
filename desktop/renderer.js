const refs = {
  runtimeStatus: document.getElementById("runtime-status"),
  handThreadMeta: document.getElementById("hand-thread-meta"),
  handThread: document.getElementById("hand-thread"),
  royalMessage: document.getElementById("royal-message"),
  sendRoyalMessage: document.getElementById("send-royal-message"),
  tickRuntime: document.getElementById("tick-runtime"),
  conveneCouncil: document.getElementById("convene-council"),
  openArtifacts: document.getElementById("open-artifacts"),
  councilTitle: document.getElementById("council-title"),
  councilStatus: document.getElementById("council-status"),
  councilSummary: document.getElementById("council-summary"),
  councilTranscript: document.getElementById("council-transcript"),
  councilOptions: document.getElementById("council-options"),
  missions: document.getElementById("missions"),
  missionCount: document.getElementById("mission-count"),
  healthCaption: document.getElementById("health-caption"),
  healthCards: document.getElementById("health-cards"),
  actionCaption: document.getElementById("action-caption"),
  actions: document.getElementById("actions"),
  identities: document.getElementById("identities"),
  activity: document.getElementById("activity"),
};

let latestView = null;

function money(value) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(value || 0);
}

function shortDate(value) {
  return new Date(value).toLocaleString();
}

function activeCouncilSession(state) {
  return state.conversations.councilSessions.find((session) => session.status === "open") || null;
}

function renderHandThread(state) {
  const messages = state.conversations.handThread.slice(-40);
  refs.handThreadMeta.textContent = `${messages.length} message(s) in audience`;
  refs.handThread.innerHTML = messages
    .map(
      (message) => `
        <article class="chat-message ${message.author}">
          <div class="chat-meta">
            <strong>${message.author === "king" ? "The King" : "The Hand"}</strong>
            <span>${shortDate(message.createdAt)}</span>
          </div>
          <p>${message.content}</p>
        </article>
      `
    )
    .join("");
  refs.handThread.scrollTop = refs.handThread.scrollHeight;
}

function renderHealth(view) {
  const { health, state, routing } = view;
  refs.runtimeStatus.textContent = state.runtime.streamLabel;
  refs.healthCaption.textContent = `${state.offices.length} offices, ${state.tools.length} tools`;
  refs.healthCards.innerHTML = [
    ["Active Missions", health.activeMissions],
    ["Queued Actions", health.queuedActions],
    ["Held Actions", health.heldActions],
    ["Completed Actions", health.completedActions],
    ["Kingdom Identities", health.identities],
    ["Pending Spend", money(health.pendingSpendUsd)],
    ["Approved Spend", money(state.treasury.approvedSpendUsd)],
    ["Providers Ready", Object.values(routing.providers).filter((provider) => provider.available).length],
  ]
    .map(
      ([label, value]) => `
        <article class="metric-card">
          <span>${label}</span>
          <strong>${value}</strong>
        </article>
      `
    )
    .join("");
}

function renderMissions(state) {
  refs.missionCount.textContent = `${state.missions.length} total`;
  refs.missions.innerHTML =
    state.missions
      .slice(0, 20)
      .map((mission) => {
        const offices = mission.officeIds
          .map((officeId) => state.offices.find((office) => office.id === officeId))
          .filter(Boolean)
          .map((office) => office.title)
          .join(", ");

        return `
          <article class="mission-card">
            <div class="mission-topline">
              <strong>${mission.title}</strong>
              <span class="tag">${mission.status}</span>
            </div>
            <p>${mission.objective}</p>
            <div class="mission-meta">
              <span>${offices || "Hand only"}</span>
              <span>${mission.actionIds.length} action(s)</span>
            </div>
            <div class="mission-actions">
              <button class="ghost-button inline-button" data-convene-mission="${mission.id}">Convene council</button>
            </div>
          </article>
        `;
      })
      .join("") || `<article class="empty-card">No missions have yet been raised.</article>`;

  document.querySelectorAll("[data-convene-mission]").forEach((button) => {
    button.addEventListener("click", async () => {
      await withBusy(button, async () => {
        await window.kingdom.conveneCouncil(button.dataset.conveneMission, "Raised from the mission ledger.");
        await refresh();
      });
    });
  });
}

function renderCouncil(state) {
  const session = activeCouncilSession(state);
  if (!session) {
    refs.councilTitle.textContent = "No council is seated";
    refs.councilStatus.textContent = "awaiting summons";
    refs.councilSummary.textContent =
      "The Small Council will gather here when the Hand needs deliberation on a live mission.";
    refs.councilTranscript.innerHTML = `<article class="empty-card">No active council transcript.</article>`;
    refs.councilOptions.innerHTML = "";
    return;
  }

  const mission = state.missions.find((item) => item.id === session.missionId);
  refs.councilTitle.textContent = mission ? mission.title : "Council session";
  refs.councilStatus.textContent = session.status;
  refs.councilSummary.textContent = session.reason;
  refs.councilTranscript.innerHTML = session.transcript
    .map(
      (speech) => `
        <article class="speech-card">
          <div class="speech-head">
            <strong>${speech.speaker}</strong>
            <span>${speech.title}</span>
          </div>
          <p class="speech-focus">${speech.focus}</p>
          <p>${speech.content}</p>
        </article>
      `
    )
    .join("");

  refs.councilOptions.innerHTML = session.options
    .map(
      (option) => `
        <button class="decision-button" data-session-id="${session.id}" data-option-id="${option.id}">
          <strong>${option.label}</strong>
          <span>${option.description}</span>
        </button>
      `
    )
    .join("");

  document.querySelectorAll("[data-option-id]").forEach((button) => {
    button.addEventListener("click", async () => {
      await withBusy(button, async () => {
        await window.kingdom.decide(button.dataset.sessionId, button.dataset.optionId);
        await refresh();
      });
    });
  });
}

function renderActions(state) {
  const actions = [...state.actions]
    .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
    .slice(0, 20);
  refs.actionCaption.textContent = `${actions.length} visible`;
  refs.actions.innerHTML =
    actions
      .map(
        (action) => `
          <article class="list-card">
            <div>
              <strong>${action.title}</strong>
              <p>${action.kind} · ${action.status}</p>
              <p>${action.estimatedCostUsd ? `Estimated spend ${money(action.estimatedCostUsd)}` : "No spend"}</p>
            </div>
            <div class="list-actions">
              ${
                action.status === "held"
                  ? `<button class="inline-button" data-approve-action="${action.id}">Approve</button>
                     <button class="inline-button danger" data-reject-action="${action.id}">Reject</button>`
                  : `<span class="tag">${action.provider || "local"}</span>`
              }
            </div>
          </article>
        `
      )
      .join("") || `<article class="empty-card">No queued or completed actions yet.</article>`;

  document.querySelectorAll("[data-approve-action]").forEach((button) => {
    button.addEventListener("click", async () => {
      await withBusy(button, async () => {
        await window.kingdom.approveAction(button.dataset.approveAction);
        await refresh();
      });
    });
  });

  document.querySelectorAll("[data-reject-action]").forEach((button) => {
    button.addEventListener("click", async () => {
      await withBusy(button, async () => {
        await window.kingdom.rejectAction(button.dataset.rejectAction);
        await refresh();
      });
    });
  });
}

function renderIdentities(state) {
  refs.identities.innerHTML =
    state.identities
      .slice(0, 20)
      .map(
        (identity) => `
          <article class="list-card">
            <div>
              <strong>${identity.name}</strong>
              <p>${identity.type} · ${identity.ownership}</p>
            </div>
            <span class="tag">${identity.status}</span>
          </article>
        `
      )
      .join("") || `<article class="empty-card">No kingdom identities yet.</article>`;
}

function renderActivity(state) {
  refs.activity.innerHTML =
    state.activity
      .slice(0, 25)
      .map(
        (event) => `
          <article class="list-card slim">
            <div>
              <strong>${event.title}</strong>
              <p>${shortDate(event.createdAt)}</p>
            </div>
            <span class="tag">${event.type}</span>
          </article>
        `
      )
      .join("") || `<article class="empty-card">No events yet.</article>`;
}

function render(view) {
  latestView = view;
  renderHandThread(view.state);
  renderHealth(view);
  renderCouncil(view.state);
  renderMissions(view.state);
  renderActions(view.state);
  renderIdentities(view.state);
  renderActivity(view.state);
}

async function refresh() {
  const view = await window.kingdom.getSnapshot();
  render(view);
}

async function withBusy(button, task) {
  const original = button.textContent;
  button.disabled = true;
  button.textContent = "Working...";
  try {
    await task();
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
}

function connectEventStream() {
  const stream = new EventSource(`${window.kingdom.apiBase}/api/runtime/stream`);
  stream.addEventListener("runtime", async () => {
    try {
      await refresh();
    } catch (error) {
      refs.runtimeStatus.textContent = error.message;
    }
  });
  stream.addEventListener("heartbeat", () => {
    if (latestView) {
      refs.runtimeStatus.textContent = latestView.state.runtime.streamLabel;
    }
  });
  stream.onerror = () => {
    refs.runtimeStatus.textContent = "The event stream is reconnecting.";
  };
}

refs.sendRoyalMessage.addEventListener("click", async () => {
  const text = refs.royalMessage.value.trim();
  if (!text) {
    refs.royalMessage.focus();
    return;
  }
  await withBusy(refs.sendRoyalMessage, async () => {
    await window.kingdom.sendToHand(text);
    refs.royalMessage.value = "";
    await refresh();
  });
});

refs.tickRuntime.addEventListener("click", async () => {
  await withBusy(refs.tickRuntime, async () => {
    await window.kingdom.tick();
    await refresh();
  });
});

refs.conveneCouncil.addEventListener("click", async () => {
  await withBusy(refs.conveneCouncil, async () => {
    const missionId = latestView?.state?.missions?.[0]?.id;
    await window.kingdom.conveneCouncil(missionId, "The king demands counsel.");
    await refresh();
  });
});

refs.openArtifacts.addEventListener("click", async () => {
  await window.kingdom.openArtifacts();
});

refresh().then(connectEventStream).catch((error) => {
  refs.runtimeStatus.textContent = error.message;
});
