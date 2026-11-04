---
name: Headless browser tests
description: Runtime details for running Vite and Chromium-based UI checks in this workspace.
---

Start Vite's `node_modules/.bin/vite` launcher as an executable, not as an argument to `node`; the workspace launcher is a shell shim. In Chrome DevTools Protocol tests, wait for `Page.loadEventFired` after `Page.reload` before interacting with newly rendered controls.

**Why:** Running the shim as JavaScript prevents Vite from starting, and interacting before the browser finishes navigation can target a stale or absent element.

**How to apply:** Use this when adding headless browser checks that spawn the local Vite app and control Chromium through CDP.
