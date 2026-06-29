import { getProvider, matchesProviderUrl, normalizeProviderIds } from "./core/providers.js";
import { runArena } from "./core/arena.js";
import { loadSettings, saveSettings } from "./core/storage.js";

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    try {
      const result = chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
      if (result?.catch) {
        result.catch(() => {});
      }
    } catch {
      // Older Chrome builds may not support this side panel behavior.
    }
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message?.type) {
    return false;
  }

  handleMessage(message, sender)
    .then((payload) => sendResponse({ ok: true, ...payload }))
    .catch((error) =>
      sendResponse({
        ok: false,
        error: error.message || String(error)
      })
    );

  return true;
});

async function handleMessage(message) {
  switch (message.type) {
    case "OPEN_PROVIDER_TABS":
      return { tabs: await openProviderTabs(message.providerIds) };
    case "RUN_ARENA":
      return {
        arena: await runArena({
          prompt: message.prompt,
          providerIds: message.providerIds,
          mode: message.mode,
          askProvider
        })
      };
    case "LOAD_SETTINGS":
      return { settings: await loadSettings() };
    case "SAVE_SETTINGS":
      return { settings: await saveSettings(message.settings) };
    case "ARENA_PROVIDER_STATUS":
      reportProviderStatus(message);
      return {};
    default:
      throw new Error(`Unknown message type: ${message.type}`);
  }
}

async function openProviderTabs(providerIds) {
  const selectedProviderIds = normalizeProviderIds(providerIds);
  const openedTabs = [];

  for (const providerId of selectedProviderIds) {
    const provider = getProvider(providerId);
    reportProviderStatus({ providerId, status: "opening" });
    const tab = await ensureProviderTab(provider);
    openedTabs.push({
      providerId,
      tabId: tab.id,
      url: tab.url || provider.url,
      status: tab.status || "unknown"
    });
    reportProviderStatus({ providerId, status: "ready" });
  }

  return openedTabs;
}

async function askProvider(providerId, prompt) {
  const provider = getProvider(providerId);
  if (!provider) {
    throw new Error(`Unknown provider: ${providerId}`);
  }

  const startedAt = Date.now();

  try {
    reportProviderStatus({ providerId, status: "opening" });
    const tab = await ensureProviderTab(provider);
    reportProviderStatus({ providerId, status: "sending" });

    const response = await sendProviderMessage(tab.id, provider, {
      type: provider.contentMessageType,
      providerId,
      prompt
    });

    const normalized = normalizeProviderResponse(provider, response, Date.now() - startedAt);
    reportProviderStatus(normalized);
    return normalized;
  } catch (error) {
    const result = {
      providerId,
      status: "error",
      content: "",
      error: contentScriptErrorToUserMessage(provider, error),
      latencyMs: Date.now() - startedAt
    };
    reportProviderStatus(result);
    return result;
  }
}

async function ensureProviderTab(provider) {
  let tab = await findProviderTab(provider);

  if (!tab) {
    tab = await createTab({ url: provider.url, active: false });
  }

  return waitForTabLoaded(tab.id);
}

async function findProviderTab(provider) {
  const tabs = await queryTabs({});
  return tabs.find((tab) => tab.id && matchesProviderUrl(tab.url, provider)) || null;
}

async function waitForTabLoaded(tabId, timeoutMs = 45000) {
  const currentTab = await getTab(tabId);
  if (currentTab.status === "complete") {
    return currentTab;
  }

  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(async () => {
      if (settled) {
        return;
      }
      settled = true;
      chrome.tabs.onUpdated.removeListener(listener);
      resolve(await getTab(tabId));
    }, timeoutMs);

    function listener(updatedTabId, changeInfo, tab) {
      if (updatedTabId !== tabId || changeInfo.status !== "complete") {
        return;
      }
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
      resolve(tab);
    }

    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function sendProviderMessage(tabId, provider, message) {
  try {
    return await sendTabMessage(tabId, message);
  } catch (firstError) {
    if (!isMissingContentScriptError(firstError)) {
      throw firstError;
    }

    await injectProviderContentScripts(tabId, provider);
    await sleep(500);
    return sendTabMessage(tabId, message);
  }
}

async function injectProviderContentScripts(tabId, provider) {
  await executeScript({
    target: { tabId },
    files: provider.contentScripts
  });
}

function normalizeProviderResponse(provider, response, fallbackLatencyMs) {
  const status = ["done", "waiting_login", "error"].includes(response?.status) ? response.status : "error";
  return {
    providerId: provider.id,
    status,
    content: typeof response?.content === "string" ? response.content : "",
    error: response?.error || (status === "waiting_login" ? provider.loginHint : ""),
    latencyMs: Number.isFinite(response?.latencyMs) ? response.latencyMs : fallbackLatencyMs
  };
}

function contentScriptErrorToUserMessage(provider, error) {
  if (isMissingContentScriptError(error)) {
    return provider.loginHint;
  }
  return error.message || String(error);
}

function isMissingContentScriptError(error) {
  const message = error?.message || String(error);
  return /receiving end does not exist|could not establish connection|no receiver/i.test(message);
}

function reportProviderStatus(update) {
  chrome.runtime.sendMessage({ type: "ARENA_PROVIDER_STATUS", ...update }, () => {
    void chrome.runtime.lastError;
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function queryTabs(queryInfo) {
  return new Promise((resolve, reject) => {
    chrome.tabs.query(queryInfo, (tabs) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve(tabs || []);
    });
  });
}

function createTab(createProperties) {
  return new Promise((resolve, reject) => {
    chrome.tabs.create(createProperties, (tab) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve(tab);
    });
  });
}

function getTab(tabId) {
  return new Promise((resolve, reject) => {
    chrome.tabs.get(tabId, (tab) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve(tab);
    });
  });
}

function sendTabMessage(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve(response);
    });
  });
}

function executeScript(details) {
  return new Promise((resolve, reject) => {
    chrome.scripting.executeScript(details, (result) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve(result);
    });
  });
}
