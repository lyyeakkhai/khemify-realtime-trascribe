function extractMeetCode(url) {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== "meet.google.com") return "";
    const slug = parsed.pathname.replace(/^\/+|\/+$/g, "");
    if (!slug || slug === "landing") return "google-meet";
    return slug;
  } catch {
    return "";
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  const roomInput = document.getElementById("room-id");
  const sourceSelect = document.getElementById("source-lang");
  const targetSelect = document.getElementById("target-lang");
  const apiInput = document.getElementById("api-url");
  const micCheck = document.getElementById("include-mic");
  const startBtn = document.getElementById("start-btn");
  const stopBtn = document.getElementById("stop-btn");
  const statusPill = document.getElementById("status-pill");
  const meetWarning = document.getElementById("meet-warning");
  const errorBox = document.getElementById("error-box");
  const downloadSrt = document.getElementById("download-srt");

  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const meetCode = extractMeetCode(activeTab?.url);
  const { activeSession, prefs } = await chrome.storage.local.get(["activeSession", "prefs"]);

  if (prefs) {
    if (prefs.sourceLang) sourceSelect.value = prefs.sourceLang;
    if (prefs.targetLang) targetSelect.value = prefs.targetLang;
    if (prefs.apiUrl) apiInput.value = prefs.apiUrl;
    if (typeof prefs.includeMic === "boolean") micCheck.checked = prefs.includeMic;
  }

  if (activeSession?.running) {
    roomInput.value = activeSession.roomId || meetCode || "google-meet";
    statusPill.textContent = "LIVE";
    statusPill.classList.add("live");
    startBtn.classList.add("hidden");
    stopBtn.classList.remove("hidden");
    downloadSrt.href = `${apiInput.value.replace(/\/+$/, "")}/api/sessions/${encodeURIComponent(roomInput.value)}/export.srt`;
    downloadSrt.classList.remove("hidden");
  } else {
    roomInput.value = meetCode || `meet-${Math.floor(100 + Math.random() * 900)}`;
    if (!meetCode) {
      meetWarning.classList.remove("hidden");
      startBtn.disabled = true;
    }
  }

  startBtn.addEventListener("click", async () => {
    errorBox.classList.add("hidden");
    if (!activeTab?.id || !meetCode) {
      errorBox.textContent = "Switch to an active meet.google.com tab first.";
      errorBox.classList.remove("hidden");
      return;
    }

    const apiUrl = apiInput.value.trim() || "http://localhost:8080";
    const roomId = roomInput.value.trim() || meetCode;

    await chrome.storage.local.set({
      prefs: {
        sourceLang: sourceSelect.value,
        targetLang: targetSelect.value,
        apiUrl,
        includeMic: micCheck.checked,
      },
    });

    startBtn.disabled = true;
    startBtn.textContent = "Connecting...";

    try {
      const streamId = await chrome.tabCapture.getMediaStreamId({
        targetTabId: activeTab.id,
      });

      await chrome.runtime.sendMessage({
        type: "START_CAPTURE",
        tabId: activeTab.id,
        streamId,
        roomId,
        sourceLang: sourceSelect.value,
        targetLang: targetSelect.value,
        apiUrl,
        includeMic: micCheck.checked,
      });

      statusPill.textContent = "LIVE";
      statusPill.classList.add("live");
      startBtn.classList.add("hidden");
      stopBtn.classList.remove("hidden");
      downloadSrt.href = `${apiUrl.replace(/\/+$/, "")}/api/sessions/${encodeURIComponent(roomId)}/export.srt`;
      downloadSrt.classList.remove("hidden");
    } catch (err) {
      errorBox.textContent = err?.message || "Failed to capture Google Meet tab audio.";
      errorBox.classList.remove("hidden");
      startBtn.disabled = false;
      startBtn.textContent = "Start live captions";
    }
  });

  stopBtn.addEventListener("click", async () => {
    stopBtn.disabled = true;
    stopBtn.textContent = "Stopping...";
    await chrome.runtime.sendMessage({
      type: "STOP_CAPTURE",
      tabId: activeTab?.id,
    });
    statusPill.textContent = "Ended";
    statusPill.classList.remove("live");
    stopBtn.classList.add("hidden");
    stopBtn.disabled = false;
    stopBtn.textContent = "Stop & save .srt";
    startBtn.classList.remove("hidden");
    startBtn.disabled = !meetCode;
    startBtn.textContent = "Start live captions";
  });
});
