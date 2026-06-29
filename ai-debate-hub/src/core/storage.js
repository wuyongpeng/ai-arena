import { normalizeProviderIds } from "./providers.js";

export const DEFAULT_SETTINGS = {
  selectedProviders: ["chatgpt", "gemini", "claude"],
  selectedMode: "quick_compare",
  lastPrompt: ""
};

const MODES = new Set(["quick_compare", "judge_mode", "debate_mode"]);

export async function loadSettings() {
  const stored = await storageGet(DEFAULT_SETTINGS);
  return sanitizeSettings(stored);
}

export async function saveSettings(settings) {
  const nextSettings = sanitizeSettings({
    ...DEFAULT_SETTINGS,
    ...(settings || {})
  });
  await storageSet(nextSettings);
  return nextSettings;
}

function sanitizeSettings(settings) {
  const selectedProviders = normalizeProviderIds(settings.selectedProviders);
  return {
    selectedProviders: selectedProviders.length ? selectedProviders : DEFAULT_SETTINGS.selectedProviders,
    selectedMode: MODES.has(settings.selectedMode) ? settings.selectedMode : DEFAULT_SETTINGS.selectedMode,
    lastPrompt: typeof settings.lastPrompt === "string" ? settings.lastPrompt : ""
  };
}

function storageGet(defaults) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(defaults, (items) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve(items);
    });
  });
}

function storageSet(items) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set(items, () => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve();
    });
  });
}
