const { contextBridge, ipcRenderer } = require("electron");

const apiBase = process.env.KINGDOM_API_URL || `http://127.0.0.1:${process.env.KINGDOM_API_PORT || "4177"}`;

async function request(path, options = {}) {
  const response = await fetch(`${apiBase}${path}`, {
    headers: {
      "content-type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "The realm returned an unexpected response.");
  }

  return payload;
}

contextBridge.exposeInMainWorld("kingdom", {
  apiBase,
  getSnapshot: () => request("/api/runtime/snapshot"),
  sendToHand: (text) =>
    request("/api/hand/message", {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  conveneCouncil: (missionId, reason) =>
    request("/api/council/convene", {
      method: "POST",
      body: JSON.stringify({ missionId, reason }),
    }),
  decide: (sessionId, optionId) =>
    request("/api/council/decision", {
      method: "POST",
      body: JSON.stringify({ sessionId, optionId }),
    }),
  approveAction: (actionId) =>
    request(`/api/actions/${actionId}/approve`, {
      method: "POST",
    }),
  rejectAction: (actionId) =>
    request(`/api/actions/${actionId}/reject`, {
      method: "POST",
    }),
  tick: () =>
    request("/api/runtime/tick", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  openArtifacts: () => ipcRenderer.invoke("kingdom:open-artifacts"),
});
