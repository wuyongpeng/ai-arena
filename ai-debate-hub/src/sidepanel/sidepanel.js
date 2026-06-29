import { PROVIDER_LIST } from "../core/providers.js";

const elements = {
  statusLine: document.querySelector("#statusLine"),
  promptInput: document.querySelector("#promptInput"),
  providerControls: document.querySelector("#providerControls"),
  debateNotice: document.querySelector("#debateNotice"),
  runButton: document.querySelector("#runButton"),
  openTabsButton: document.querySelector("#openTabsButton"),
  clearButton: document.querySelector("#clearButton"),
  resultsGrid: document.querySelector("#resultsGrid"),
  judgeSection: document.querySelector("#judgeSection"),
  judgeConsensus: document.querySelector("#judgeConsensus"),
  judgeDisagreement: document.querySelector("#judgeDisagreement"),
  judgeWinner: document.querySelector("#judgeWinner"),
  judgeFinalAnswer: document.querySelector("#judgeFinalAnswer"),
  judgeRisks: document.querySelector("#judgeRisks")
};

const providerState = Object.fromEntries(
  PROVIDER_LIST.map((provider) => [
    provider.id,
    {
      providerId: provider.id,
      status: "idle",
      content: "",
      error: "",
      latencyMs: null
    }
  ])
);

let saveTimer = null;
let activeRun = false;

init();

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type !== "ARENA_PROVIDER_STATUS") {
    return false;
  }
  if (message.providerId && providerState[message.providerId]) {
    providerState[message.providerId] = {
      ...providerState[message.providerId],
      ...message
    };
    renderResults();
  }
  return false;
});

async function init() {
  renderProviderControls();
  renderResults();
  bindEvents();

  try {
    const response = await sendRuntimeMessage({ type: "LOAD_SETTINGS" });
    applySettings(response.settings);
  } catch (error) {
    setStatus(error.message || String(error), true);
  }
}

function bindEvents() {
  elements.runButton.addEventListener("click", runArena);
  elements.openTabsButton.addEventListener("click", openProviderTabs);
  elements.clearButton.addEventListener("click", clearAll);
  elements.promptInput.addEventListener("input", scheduleSaveSettings);

  elements.providerControls.addEventListener("change", () => {
    scheduleSaveSettings();
  });

  document.querySelectorAll("input[name='mode']").forEach((input) => {
    input.addEventListener("change", () => {
      updateModeNotice();
      scheduleSaveSettings();
    });
  });
}

function renderProviderControls() {
  elements.providerControls.replaceChildren(
    ...PROVIDER_LIST.map((provider) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      const name = document.createElement("span");
      input.type = "checkbox";
      input.name = "providers";
      input.value = provider.id;
      name.textContent = provider.name;
      label.append(input, name);
      return label;
    })
  );
}

async function runArena() {
  if (activeRun) {
    return;
  }

  const prompt = elements.promptInput.value.trim();
  const providerIds = getSelectedProviders();
  const mode = getSelectedMode();

  if (!prompt) {
    setStatus("Enter a question first.", true);
    elements.promptInput.focus();
    return;
  }

  if (!providerIds.length) {
    setStatus("Select at least one provider.", true);
    return;
  }

  resetSelectedProviderState(providerIds, mode === "debate_mode" ? "idle" : "opening");
  renderJudge(null);
  renderResults();
  setStatus(mode === "debate_mode" ? "debate_mode coming soon." : "Running...");
  setBusy(true);

  try {
    await saveCurrentSettings();
    const response = await sendRuntimeMessage({
      type: "RUN_ARENA",
      prompt,
      providerIds,
      mode
    });

    if (response.arena?.status === "not_implemented") {
      setStatus("debate_mode coming soon.");
    } else {
      setStatus("Done.");
    }

    mergeResults(response.arena?.results || {});
    renderJudge(response.arena?.judge || null);
    renderResults();
  } catch (error) {
    setStatus(error.message || String(error), true);
  } finally {
    setBusy(false);
  }
}

async function openProviderTabs() {
  const providerIds = getSelectedProviders();
  if (!providerIds.length) {
    setStatus("Select at least one provider.", true);
    return;
  }

  resetSelectedProviderState(providerIds, "opening");
  renderResults();
  setStatus("Opening provider tabs...");
  setBusy(true);

  try {
    await saveCurrentSettings();
    await sendRuntimeMessage({ type: "OPEN_PROVIDER_TABS", providerIds });
    setStatus("Tabs opened. Log in on each provider page if needed.");
  } catch (error) {
    setStatus(error.message || String(error), true);
  } finally {
    setBusy(false);
  }
}

function clearAll() {
  elements.promptInput.value = "";
  for (const provider of PROVIDER_LIST) {
    providerState[provider.id] = {
      providerId: provider.id,
      status: "idle",
      content: "",
      error: "",
      latencyMs: null
    };
  }
  renderJudge(null);
  renderResults();
  setStatus("");
  scheduleSaveSettings();
}

function applySettings(settings) {
  const selectedProviders = new Set(settings.selectedProviders || []);
  document.querySelectorAll("input[name='providers']").forEach((input) => {
    input.checked = selectedProviders.has(input.value);
  });

  const mode = settings.selectedMode || "quick_compare";
  const modeInput = document.querySelector(`input[name='mode'][value='${mode}']`);
  if (modeInput) {
    modeInput.checked = true;
  }

  elements.promptInput.value = settings.lastPrompt || "";
  updateModeNotice();
}

function getSelectedProviders() {
  return Array.from(document.querySelectorAll("input[name='providers']:checked")).map((input) => input.value);
}

function getSelectedMode() {
  return document.querySelector("input[name='mode']:checked")?.value || "quick_compare";
}

function scheduleSaveSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveCurrentSettings, 250);
}

async function saveCurrentSettings() {
  return sendRuntimeMessage({
    type: "SAVE_SETTINGS",
    settings: {
      selectedProviders: getSelectedProviders(),
      selectedMode: getSelectedMode(),
      lastPrompt: elements.promptInput.value
    }
  });
}

function resetSelectedProviderState(providerIds, status) {
  const selected = new Set(providerIds);
  for (const provider of PROVIDER_LIST) {
    providerState[provider.id] = {
      providerId: provider.id,
      status: selected.has(provider.id) ? status : "idle",
      content: "",
      error: "",
      latencyMs: null
    };
  }
}

function mergeResults(results) {
  for (const [providerId, result] of Object.entries(results)) {
    if (!providerState[providerId]) {
      continue;
    }
    providerState[providerId] = {
      ...providerState[providerId],
      ...result
    };
  }
}

function renderResults() {
  elements.resultsGrid.replaceChildren(
    ...PROVIDER_LIST.map((provider) => {
      const state = providerState[provider.id];
      const card = document.createElement("article");
      const header = document.createElement("header");
      const title = document.createElement("h3");
      const badge = document.createElement("span");
      const latency = document.createElement("div");
      const answer = document.createElement("pre");

      card.className = "provider-card";
      title.textContent = provider.name;
      badge.className = "status-badge";
      badge.dataset.status = state.status;
      badge.textContent = state.status;
      latency.className = "latency";
      latency.textContent = state.latencyMs ? `${formatMs(state.latencyMs)}` : "";
      answer.className = "answer";

      if (state.error) {
        answer.textContent = state.error;
        answer.classList.add("error-text");
      } else if (state.content) {
        answer.textContent = state.content;
      } else {
        answer.textContent = "No answer yet.";
        answer.classList.add("empty-text");
      }

      header.append(title, badge);
      card.append(header, latency, answer);
      return card;
    })
  );
}

function renderJudge(judge) {
  const hasJudge = Boolean(judge);
  elements.judgeSection.hidden = !hasJudge;
  if (!hasJudge) {
    return;
  }

  elements.judgeConsensus.textContent = formatList(judge.consensus);
  elements.judgeDisagreement.textContent = formatList(judge.disagreements);
  elements.judgeWinner.textContent = judge.winner || "none";
  elements.judgeFinalAnswer.textContent = judge.finalAnswer || "";
  elements.judgeRisks.textContent = formatList(judge.risks);
}

function updateModeNotice() {
  elements.debateNotice.hidden = getSelectedMode() !== "debate_mode";
}

function setBusy(isBusy) {
  activeRun = isBusy;
  elements.runButton.disabled = isBusy;
  elements.openTabsButton.disabled = isBusy;
}

function setStatus(message, isError = false) {
  elements.statusLine.textContent = message;
  elements.statusLine.classList.toggle("error", isError);
}

function formatList(value) {
  if (Array.isArray(value)) {
    return value.length ? value.join("\n") : "none";
  }
  return value || "none";
}

function formatMs(ms) {
  if (ms < 1000) {
    return `${ms} ms`;
  }
  return `${(ms / 1000).toFixed(1)} s`;
}

function sendRuntimeMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      if (!response?.ok) {
        reject(new Error(response?.error || "Extension message failed."));
        return;
      }
      resolve(response);
    });
  });
}
