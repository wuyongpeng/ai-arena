(() => {
  if (window.AIDebateHubDom) {
    return;
  }

  function now() {
    return Date.now();
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function waitForElement(selectors, timeoutMs = 30000, root = document) {
    const selectorList = toSelectorList(selectors);
    const startedAt = now();

    return new Promise((resolve) => {
      let timer = null;
      let observer = null;

      const cleanup = () => {
        if (timer) {
          clearTimeout(timer);
        }
        if (observer) {
          observer.disconnect();
        }
      };

      const find = () => {
        const element = findFirstVisible(selectorList, root);
        if (element) {
          cleanup();
          resolve(element);
          return;
        }

        if (now() - startedAt >= timeoutMs) {
          cleanup();
          resolve(null);
        }
      };

      observer = new MutationObserver(find);
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["disabled", "aria-disabled", "hidden", "style", "class"]
      });

      timer = setInterval(find, 250);
      find();
    });
  }

  function setTextToEditableElement(element, text) {
    if (!element) {
      return false;
    }

    element.focus();

    if (isTextControl(element)) {
      setNativeValue(element, text);
      dispatchInputEvents(element);
      return true;
    }

    if (isEditable(element)) {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(element);
      selection.removeAllRanges();
      selection.addRange(range);

      const inserted = document.execCommand?.("insertText", false, text);
      if (!inserted || !element.textContent?.includes(text.slice(0, 20))) {
        element.textContent = text;
      }

      dispatchInputEvents(element);
      return true;
    }

    return false;
  }

  function clickElement(element) {
    if (!element || isDisabled(element)) {
      return false;
    }

    element.scrollIntoView({ block: "center", inline: "center" });
    element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, view: window }));
    element.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, view: window }));
    element.click();
    return true;
  }

  async function waitForStableText(getTextFn, options = {}) {
    const timeoutMs = options.timeoutMs ?? 120000;
    const stableMs = options.stableMs ?? 2500;
    const intervalMs = options.intervalMs ?? 600;
    const minLength = options.minLength ?? 20;
    const startedAt = now();
    let lastText = "";
    let lastChangedAt = now();
    let sawText = false;

    while (now() - startedAt < timeoutMs) {
      const currentText = normalizeText(getTextFn());

      if (currentText !== lastText) {
        lastText = currentText;
        lastChangedAt = now();
      }

      if (currentText.length >= minLength) {
        sawText = true;
      }

      if (sawText && now() - lastChangedAt >= stableMs) {
        return {
          text: currentText,
          timedOut: false,
          latencyMs: now() - startedAt
        };
      }

      await sleep(intervalMs);
    }

    return {
      text: lastText,
      timedOut: true,
      latencyMs: now() - startedAt
    };
  }

  function findFirstVisible(selectors, root = document) {
    for (const selector of toSelectorList(selectors)) {
      const elements = Array.from(root.querySelectorAll(selector));
      const element = elements.find(isVisibleAndEnabled);
      if (element) {
        return element;
      }
    }
    return null;
  }

  function getVisibleTextFromLast(selectors, root = document) {
    const nodes = [];
    for (const selector of toSelectorList(selectors)) {
      nodes.push(...Array.from(root.querySelectorAll(selector)).filter(isVisible));
    }
    const element = nodes.at(-1);
    return normalizeText(element?.innerText || element?.textContent || "");
  }

  function getVisibleElements(selectors, root = document) {
    const seen = new Set();
    const elements = [];
    for (const selector of toSelectorList(selectors)) {
      for (const element of Array.from(root.querySelectorAll(selector))) {
        if (!seen.has(element) && isVisible(element)) {
          seen.add(element);
          elements.push(element);
        }
      }
    }
    return elements;
  }

  function normalizeText(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function toSelectorList(selectors) {
    return Array.isArray(selectors) ? selectors : [selectors];
  }

  function isVisibleAndEnabled(element) {
    return isVisible(element) && !isDisabled(element);
  }

  function isVisible(element) {
    if (!element || !element.isConnected) {
      return false;
    }
    const style = window.getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
      return false;
    }
    return element.getClientRects().length > 0;
  }

  function isDisabled(element) {
    return (
      element.disabled ||
      element.getAttribute("aria-disabled") === "true" ||
      element.closest("[aria-disabled='true']") ||
      element.closest("[disabled]")
    );
  }

  function isTextControl(element) {
    return element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement;
  }

  function isEditable(element) {
    return element.isContentEditable || element.getAttribute("role") === "textbox";
  }

  function setNativeValue(element, value) {
    const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
    if (setter) {
      setter.call(element, value);
    } else {
      element.value = value;
    }
  }

  function dispatchInputEvents(element) {
    try {
      element.dispatchEvent(
        new InputEvent("input", {
          inputType: "insertText",
          data: element.value || element.textContent || "",
          bubbles: true,
          composed: true
        })
      );
    } catch {
      element.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    }
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }

  window.AIDebateHubDom = {
    waitForElement,
    setTextToEditableElement,
    clickElement,
    waitForStableText,
    sleep,
    now,
    findFirstVisible,
    getVisibleTextFromLast,
    getVisibleElements,
    normalizeText
  };
})();
