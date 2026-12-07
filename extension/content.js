// Khemify Live Content Script for Google Meet (https://meet.google.com/*)
// Injects an isolated Shadow DOM bottom-third subtitle overlay directly over the Meet call.

(() => {
  const HOST_ID = "khemify-meet-overlay-host";
  let overlayRoot = null;
  let containerEl = null;
  let statusDotEl = null;
  let statusTextEl = null;
  let primaryEl = null;
  let secondaryEl = null;
  let hideTimer = null;

  function ensureOverlay() {
    if (overlayRoot && document.getElementById(HOST_ID)) {
      return;
    }

    const host = document.createElement("div");
    host.id = HOST_ID;
    host.style.cssText =
      "position:fixed;inset:auto 0 88px 0;z-index:2147483647;display:flex;justify-content:center;pointer-events:none;padding:0 24px;";

    overlayRoot = host.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = `
      .kh-plate {
        width: 100%;
        max-width: 860px;
        background: rgba(11, 13, 16, 0.88);
        backdrop-filter: blur(10px);
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 12px;
        padding: 14px 20px 16px;
        color: #F5F7FA;
        font-family: "Kantumruy Pro", "Inter", system-ui, -apple-system, sans-serif;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
        transition: opacity 180ms ease-out;
        pointer-events: auto;
      }
      .kh-plate.hidden {
        opacity: 0;
        pointer-events: none;
      }
      .kh-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 6px;
        font-size: 11px;
        font-weight: 600;
        color: #A6B0C3;
      }
      .kh-badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .kh-dot {
        width: 7px;
        height: 7px;
        border-radius: 999px;
        background: #9CA3AF;
      }
      .kh-dot.live { background: #22C55E; }
      .kh-dot.warn { background: #F2B84B; }
      .kh-close {
        background: transparent;
        border: none;
        color: #9CA3AF;
        cursor: pointer;
        font-size: 14px;
        line-height: 1;
        padding: 2px 6px;
      }
      .kh-close:hover { color: #FFFFFF; }
      .kh-primary {
        margin: 0;
        font-size: 24px;
        font-weight: 600;
        line-height: 1.32;
        color: #F5F7FA;
        transition: opacity 120ms ease-out;
        overflow-wrap: break-word;
      }
      .kh-primary.partial { opacity: 0.65; }
      .kh-secondary {
        margin: 4px 0 0;
        font-size: 16px;
        font-weight: 400;
        line-height: 1.55;
        color: #9CA3AF;
        padding-block: 2px;
        transition: opacity 120ms ease-out;
        overflow-wrap: break-word;
      }
      .kh-secondary.partial { opacity: 0.60; }
    `;

    containerEl = document.createElement("div");
    containerEl.className = "kh-plate hidden";

    const top = document.createElement("div");
    top.className = "kh-top";

    const badge = document.createElement("span");
    badge.className = "kh-badge";

    statusDotEl = document.createElement("span");
    statusDotEl.className = "kh-dot";

    statusTextEl = document.createElement("span");
    statusTextEl.textContent = "Khemify Live";

    badge.appendChild(statusDotEl);
    badge.appendChild(statusTextEl);

    const closeBtn = document.createElement("button");
    closeBtn.className = "kh-close";
    closeBtn.type = "button";
    closeBtn.title = "Hide caption bar";
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => {
      containerEl.classList.add("hidden");
    });

    top.appendChild(badge);
    top.appendChild(closeBtn);

    primaryEl = document.createElement("p");
    primaryEl.className = "kh-primary";
    primaryEl.textContent = "Listening to Google Meet audio...";

    secondaryEl = document.createElement("p");
    secondaryEl.className = "kh-secondary";
    secondaryEl.style.display = "none";

    containerEl.appendChild(top);
    containerEl.appendChild(primaryEl);
    containerEl.appendChild(secondaryEl);

    overlayRoot.appendChild(style);
    overlayRoot.appendChild(containerEl);
    document.documentElement.appendChild(host);
  }

  function showOverlay() {
    ensureOverlay();
    containerEl.classList.remove("hidden");
    if (hideTimer) clearTimeout(hideTimer);
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || !msg.type) return;

    if (msg.type === "MEET_STATUS") {
      if (msg.status === "ended") {
        if (containerEl) {
          statusDotEl.className = "kh-dot";
          statusTextEl.textContent = "Khemify Live · Ended";
          hideTimer = setTimeout(() => {
            containerEl?.classList.add("hidden");
          }, 2500);
        }
        return;
      }

      showOverlay();
      if (msg.status === "live") {
        statusDotEl.className = "kh-dot live";
        statusTextEl.textContent = `Khemify Live · ${msg.roomId || "Meet"}`;
      } else {
        statusDotEl.className = "kh-dot warn";
        statusTextEl.textContent = `Khemify Live · ${msg.status || "Connecting"}`;
      }
      return;
    }

    if (msg.type === "MEET_ERROR") {
      showOverlay();
      statusDotEl.className = "kh-dot warn";
      statusTextEl.textContent = "Khemify Live · Error";
      primaryEl.className = "kh-primary";
      primaryEl.textContent = msg.error || "Connection error";
      secondaryEl.style.display = "none";
      return;
    }

    if (msg.type === "MEET_SUBTITLE" && msg.subtitle) {
      const sub = msg.subtitle;
      showOverlay();
      statusDotEl.className = "kh-dot live";
      statusTextEl.textContent = `Khemify Live · ${sub.room_id || "Meet"}`;

      const isPartial = sub.status === "partial";
      primaryEl.className = isPartial ? "kh-primary partial" : "kh-primary";
      primaryEl.textContent = sub.translated_text || sub.source_text || "…";

      if (sub.source_text && sub.source_text !== sub.translated_text) {
        secondaryEl.style.display = "block";
        secondaryEl.className = isPartial ? "kh-secondary partial" : "kh-secondary";
        secondaryEl.textContent = sub.source_text;
      } else {
        secondaryEl.style.display = "none";
      }
    }
  });
})();
