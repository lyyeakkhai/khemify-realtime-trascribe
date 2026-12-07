// Khemify Live MV3 Service Worker
// Coordinates Offscreen audio capture and relays live subtitles to the Google Meet tab.

const OFFSCREEN_URL = "offscreen.html";

async function ensureOffscreenDocument() {
  const existing = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)],
  });
  if (existing.length > 0) {
    return;
  }
  await chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: ["USER_MEDIA", "AUDIO_PLAYBACK"],
    justification: "Capture Google Meet tab audio and stream 16 kHz PCM to Khemify Live gateway.",
  });
}

async function sendToMeetTab(tabId, payload) {
  if (!tabId) return;
  try {
    await chrome.tabs.sendMessage(tabId, payload);
  } catch {
    // Tab may have navigated or closed
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    if (!message || !message.type) {
      sendResponse({ ok: false });
      return;
    }

    if (message.type === "START_CAPTURE") {
      await chrome.storage.local.set({
        activeSession: {
          running: true,
          tabId: message.tabId,
          roomId: message.roomId,
          sourceLang: message.sourceLang,
          targetLang: message.targetLang,
          apiUrl: message.apiUrl,
          startedAt: Date.now(),
        },
      });

      await ensureOffscreenDocument();
      await chrome.runtime.sendMessage({
        target: "offscreen",
        type: "OFFSCREEN_START",
        streamId: message.streamId,
        tabId: message.tabId,
        roomId: message.roomId,
        sourceLang: message.sourceLang,
        targetLang: message.targetLang,
        apiUrl: message.apiUrl,
        includeMic: Boolean(message.includeMic),
      });

      await chrome.action.setBadgeText({ text: "LIVE" });
      await chrome.action.setBadgeBackgroundColor({ color: "#6A16D8" });
      await sendToMeetTab(message.tabId, { type: "MEET_STATUS", status: "connecting", roomId: message.roomId });
      sendResponse({ ok: true });
      return;
    }

    if (message.type === "STOP_CAPTURE") {
      const { activeSession } = await chrome.storage.local.get("activeSession");
      const tabId = message.tabId || activeSession?.tabId;

      try {
        await chrome.runtime.sendMessage({
          target: "offscreen",
          type: "OFFSCREEN_STOP",
        });
      } catch {
        // Offscreen may already be closed
      }

      if (activeSession) {
        await chrome.storage.local.set({
          activeSession: { ...activeSession, running: false },
        });
      }
      await chrome.action.setBadgeText({ text: "" });
      await sendToMeetTab(tabId, { type: "MEET_STATUS", status: "ended" });
      sendResponse({ ok: true });
      return;
    }

    if (message.type === "OFFSCREEN_EVENT") {
      const { activeSession } = await chrome.storage.local.get("activeSession");
      const tabId = message.tabId || activeSession?.tabId;
      await sendToMeetTab(tabId, message.payload);
      sendResponse({ ok: true });
      return;
    }

    sendResponse({ ok: false });
  })();

  return true;
});
