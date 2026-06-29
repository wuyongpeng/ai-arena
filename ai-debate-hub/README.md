# AI Debate Hub

AI Debate Hub is an MVP Chrome Manifest V3 extension for comparing answers from AI web apps you are already logged into.

This version does not use API keys, does not call OpenAI/Gemini/Claude APIs, and does not run a backend. It reuses the user's active browser sessions on ChatGPT, Gemini, and Claude pages through visible tabs and content scripts.

## Current Behavior

- Opens as a Chrome side panel.
- Opens selected provider tabs for login and use.
- Sends one prompt to selected provider pages through content scripts.
- Aggregates provider status, answer text, errors, and latency.
- Supports `quick_compare`.
- Supports `judge_mode` with a local heuristic judge.
- Shows `debate_mode` as coming soon.

## Load Locally

1. Open `chrome://extensions`.
2. Enable Developer Mode.
3. Click Load unpacked.
4. Select the `ai-debate-hub` project directory.
5. Click the extension icon to open the side panel.
6. Click Open Tabs.
7. Log in to ChatGPT, Gemini, and Claude in the opened tabs.
8. Return to the side panel, enter a question, choose providers and a mode, then run.

## Privacy and Safety Boundaries

- No API key settings are implemented.
- No cookies, tokens, or account credentials are read, exported, or stored.
- The extension does not use the `cookies` API.
- The extension does not bypass login, captcha, fraud checks, usage limits, or paid access.
- Third-party sites are not embedded in iframes.
- Provider tabs are opened visibly so the user can see and control the pages being used.

## Limitations

- Provider DOM structures change often, so selectors may need updates.
- Login, captcha, paywall, or risk-control pages must be handled manually by the user.
- Answer capture waits for stable visible text and may miss streaming edge cases.
- The judge is local and heuristic; it is not an AI judge or fact checker.
- `debate_mode` is a UI placeholder only in this MVP.

## Suggested Next Steps

- Improve provider DOM adapters in `src/content/chatgpt-content.js`, `src/content/gemini-content.js`, and `src/content/claude-content.js`.
- Add richer shared helpers in `src/content/dom-utils.js`.
- Add streaming-aware answer capture for each provider.
- Persist and export debate records.
- Implement full multi-round `debate_mode`.
- Optionally add a future BYOK/API mode as a separate, explicit path.
