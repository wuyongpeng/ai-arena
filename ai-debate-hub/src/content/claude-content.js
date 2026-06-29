(() => {
  if (window.__AI_DEBATE_HUB_CLAUDE_CONTENT__) {
    return;
  }
  window.__AI_DEBATE_HUB_CLAUDE_CONTENT__ = true;

  const providerId = "claude";
  const loginHint = "请先登录 Claude";
  const dom = window.AIDebateHubDom;

  const selectors = {
    input: [
      "div.ProseMirror[contenteditable='true']",
      "div[contenteditable='true'][role='textbox']",
      "textarea[placeholder*='Claude']",
      "textarea"
    ],
    send: [
      "button[aria-label*='Send Message']:not([disabled])",
      "button[aria-label*='Send']:not([disabled])",
      "button[type='submit']:not([disabled])"
    ],
    answers: [
      "[data-testid='message']",
      ".font-claude-message",
      "div[data-is-streaming]",
      "article"
    ]
  };

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type !== "ASK_PROVIDER") {
      return false;
    }

    askProvider(message.prompt)
      .then(sendResponse)
      .catch((error) =>
        sendResponse({
          providerId,
          status: "error",
          content: "",
          error: error.message || String(error),
          latencyMs: 0
        })
      );

    return true;
  });

  async function askProvider(prompt) {
    const startedAt = dom.now();
    const input = await dom.waitForElement(selectors.input, 20000);

    if (!input) {
      return waitingLogin(startedAt);
    }

    const beforeCount = getAnswerElements().length;
    const beforeText = getLatestAnswerText();
    const didSetText = dom.setTextToEditableElement(input, prompt);

    if (!didSetText) {
      return errorResult("Could not write to Claude input.", startedAt);
    }

    await dom.sleep(300);
    const sendButton = dom.findFirstVisible(selectors.send);

    if (!sendButton) {
      return errorResult("Could not find Claude send button.", startedAt);
    }

    if (!dom.clickElement(sendButton)) {
      return errorResult("Could not click Claude send button.", startedAt);
    }

    publishStatus("generating");

    const stable = await dom.waitForStableText(() => getNewAnswerText(beforeCount, beforeText), {
      timeoutMs: 120000,
      stableMs: 3000,
      minLength: 20
    });

    if (!stable.text) {
      return errorResult(stable.timedOut ? "Timed out waiting for Claude answer." : "Claude returned no text.", startedAt);
    }

    return {
      providerId,
      status: "done",
      content: stable.text,
      error: "",
      latencyMs: dom.now() - startedAt
    };
  }

  function getNewAnswerText(beforeCount, beforeText) {
    const answers = getAnswerElements();
    const newAnswers = answers.slice(beforeCount);
    const candidate = newAnswers.at(-1) || answers.at(-1);
    const text = dom.normalizeText(candidate?.innerText || candidate?.textContent || "");
    return text && text !== beforeText ? text : "";
  }

  function getLatestAnswerText() {
    return dom.getVisibleTextFromLast(selectors.answers);
  }

  function getAnswerElements() {
    return dom.getVisibleElements(selectors.answers);
  }

  function waitingLogin(startedAt) {
    return {
      providerId,
      status: "waiting_login",
      content: "",
      error: loginHint,
      latencyMs: dom.now() - startedAt
    };
  }

  function errorResult(message, startedAt) {
    return {
      providerId,
      status: "error",
      content: "",
      error: message,
      latencyMs: dom.now() - startedAt
    };
  }

  function publishStatus(status) {
    chrome.runtime.sendMessage({ type: "ARENA_PROVIDER_STATUS", providerId, status }, () => {
      void chrome.runtime.lastError;
    });
  }
})();
