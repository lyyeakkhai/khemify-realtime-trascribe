// Khemify Live Offscreen Audio Capture & WebSocket Relay

let audioCtx = null;
let workletNode = null;
let tabStream = null;
let micStream = null;
let playbackAudio = null;
let ws = null;
let currentTabId = null;

function toWsBase(httpBase) {
  const clean = (httpBase || "http://localhost:8080").replace(/\/+$/, "");
  if (clean.startsWith("https://")) return "wss://" + clean.slice(8);
  if (clean.startsWith("http://")) return "ws://" + clean.slice(7);
  return "ws://localhost:8080";
}

function forwardToTab(payload) {
  chrome.runtime.sendMessage({
    type: "OFFSCREEN_EVENT",
    tabId: currentTabId,
    payload,
  }).catch(() => {});
}

async function stopCapture() {
  if (ws && ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify({ type: "control", action: "stop" }));
    } catch {
      // ignore
    }
  }

  setTimeout(() => {
    if (ws) {
      try { ws.close(); } catch {}
      ws = null;
    }
  }, 250);

  if (workletNode) {
    try {
      workletNode.port.close();
      workletNode.disconnect();
    } catch {}
    workletNode = null;
  }

  if (playbackAudio) {
    try {
      playbackAudio.pause();
      playbackAudio.srcObject = null;
    } catch {}
    playbackAudio = null;
  }

  for (const s of [tabStream, micStream]) {
    if (s) {
      s.getTracks().forEach((t) => t.stop());
    }
  }
  tabStream = null;
  micStream = null;

  if (audioCtx) {
    try {
      await audioCtx.close();
    } catch {}
    audioCtx = null;
  }
}

async function startCapture(msg) {
  await stopCapture();
  currentTabId = msg.tabId;

  const apiBase = (msg.apiUrl || "http://localhost:8080").replace(/\/+$/, "");
  const wsUrl = `${toWsBase(apiBase)}/ws/ingest/${encodeURIComponent(msg.roomId)}`;

  // 1. Initialize room metadata on Go gateway
  try {
    await fetch(`${apiBase}/api/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        room_id: msg.roomId,
        title: `Google Meet (${msg.roomId})`,
        platform: "google_meet",
        source_lang: msg.sourceLang || "km-en",
        target_lang: msg.targetLang || "en",
      }),
    });
  } catch {
    forwardToTab({
      type: "MEET_ERROR",
      error: "Cannot reach Khemify Go gateway at " + apiBase,
    });
    return;
  }

  // 2. Capture Google Meet tab audio via tabCapture streamId
  try {
    tabStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        mandatory: {
          chromeMediaSource: "tab",
          chromeMediaSourceId: msg.streamId,
        },
      },
      video: false,
    });
  } catch (err) {
    forwardToTab({
      type: "MEET_ERROR",
      error: "Tab audio capture failed: " + (err?.message || "unknown error"),
    });
    return;
  }

  // Keep Google Meet audio audible to the user's speakers/headphones!
  playbackAudio = new Audio();
  playbackAudio.srcObject = tabStream;
  playbackAudio.play().catch(() => {});

  // 3. Optionally capture user's microphone so both sides are transcribed
  if (msg.includeMic) {
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
    } catch {
      // Mic permission not yet granted in extension; continue cleanly with tab audio
      micStream = null;
    }
  }

  // 4. Open WebSocket to Go gateway
  ws = new WebSocket(wsUrl);
  ws.binaryType = "arraybuffer";

  ws.onopen = () => {
    forwardToTab({ type: "MEET_STATUS", status: "live", roomId: msg.roomId });
  };

  ws.onmessage = (event) => {
    if (typeof event.data !== "string") return;
    try {
      const data = JSON.parse(event.data);
      if (data.type === "subtitle") {
        forwardToTab({ type: "MEET_SUBTITLE", subtitle: data });
      } else if (data.type === "status") {
        forwardToTab({ type: "MEET_STATUS", status: data.status, roomId: msg.roomId });
      }
    } catch {
      // ignore
    }
  };

  ws.onerror = () => {
    forwardToTab({ type: "MEET_ERROR", error: "WebSocket connection to Go gateway failed." });
  };

  ws.onclose = () => {
    forwardToTab({ type: "MEET_STATUS", status: "ended", roomId: msg.roomId });
  };

  // 5. Mix Tab (+ optional Mic) into 16 kHz mono AudioWorklet
  audioCtx = new AudioContext();
  if (audioCtx.state === "suspended") {
    await audioCtx.resume();
  }
  await audioCtx.audioWorklet.addModule(chrome.runtime.getURL("pcm-processor.js"));

  workletNode = new AudioWorkletNode(audioCtx, "khemify-pcm-processor", {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
  });

  const mixBus = audioCtx.createGain();
  mixBus.gain.value = micStream ? 0.85 : 1.0;

  const tabSrc = audioCtx.createMediaStreamSource(tabStream);
  tabSrc.connect(mixBus);

  if (micStream) {
    const micSrc = audioCtx.createMediaStreamSource(micStream);
    micSrc.connect(mixBus);
  }

  const silentSink = audioCtx.createGain();
  silentSink.gain.value = 0;

  mixBus.connect(workletNode);
  workletNode.connect(silentSink);
  silentSink.connect(audioCtx.destination);

  workletNode.port.onmessage = (event) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(event.data);
    }
  };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.target !== "offscreen") return;
  (async () => {
    if (message.type === "OFFSCREEN_START") {
      await startCapture(message);
      sendResponse({ ok: true });
    } else if (message.type === "OFFSCREEN_STOP") {
      await stopCapture();
      sendResponse({ ok: true });
    }
  })();
  return true;
});
