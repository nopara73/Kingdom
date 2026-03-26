# Kingdom

`Kingdom` is a desktop-first autonomous orchestration runtime. The king speaks to the Hand, the Hand raises missions, the Council deliberates when needed, and workers execute real actions across the computer, browser, network, files, and kingdom-owned identities.

This is not a static dashboard or business-specific workflow tool. The runtime is designed as a sovereign operating layer that can turn royal commands into missions, actions, evidence, council sessions, and persistent execution state.

## What It Does

- Provides a throne-room desktop shell built with `Electron`.
- Lets the king chat directly with the Hand through a live command surface.
- Creates missions dynamically from royal commands instead of relying on hardcoded business flows.
- Convenes a live Council around real mission state, evidence, and guarded actions.
- Executes real actions including shell commands, file writes, HTTP requests, downloads, browser launches, and identity bootstrap steps.
- Persists runtime state and event history so the realm survives restarts.

## Project Layout

- `desktop/`: throne room UI, preload bridge, and Electron entry point.
- `cloud/api/`: runtime control plane, command endpoints, and event streaming.
- `cloud/workers/`: mission worker loop and execution tools.
- `shared/kingdom/`: runtime domain model, orchestration engine, roles, routing, and persistence.
- `shared/prompts/`: Hand and council prompt contracts.
- `runtime/`: local persistent state, event logs, and generated artifacts.

## Run The Realm

Run the full stack:

```bash
npm run kingdom
```

Run services separately:

```bash
npm run api
npm run worker
npm run desktop
```

Run the smoke test:

```bash
npm run smoke
```

## Example Commands For The Hand

Commands can be strategic or directly executable. Examples:

```text
run node -e "console.log('hail the realm')"
open https://example.com
fetch https://example.com
write runtime/notes.txt :: the hand has spoken
create identity House Meridian
bootstrap account OpenAI at https://platform.openai.com/signup
council
```

## Current Scope

The current runtime is local-first and policy-driven:

- The king's personal accounts are treated as off-limits by default.
- Kingdom-owned identities can be created and tracked.
- Spend-sensitive actions can be held for approval.
- External model-provider use is availability-aware and falls back to local orchestration when keys do not exist yet.
