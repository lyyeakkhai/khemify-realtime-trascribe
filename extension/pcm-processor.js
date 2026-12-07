// Khemify Live AudioWorkletProcessor (Chrome Extension Offscreen)
// Downsamples browser audio to 16 kHz, 16-bit signed LE mono PCM in 30 ms frames (480 samples).

const TARGET_SAMPLE_RATE = 16000;
const FRAME_SAMPLES = 480;

class KhemifyPCMProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Int16Array(FRAME_SAMPLES);
    this._writeIndex = 0;
    this._ratio = sampleRate / TARGET_SAMPLE_RATE;
    this._readPos = 0;
    this._lastSample = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) {
      return true;
    }

    const ch0 = input[0];
    const ch1 = input.length > 1 ? input[1] : null;
    const len = ch0.length;
    if (len === 0) {
      return true;
    }

    const ratio = this._ratio;
    let pos = this._readPos;

    while (pos < len) {
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = idx >= 0 ? (ch1 ? (ch0[idx] + ch1[idx]) * 0.5 : ch0[idx]) : this._lastSample;
      const nextIdx = idx + 1;
      let sample;
      if (nextIdx < len) {
        const s1 = ch1 ? (ch0[nextIdx] + ch1[nextIdx]) * 0.5 : ch0[nextIdx];
        sample = s0 + (s1 - s0) * frac;
      } else {
        sample = s0;
      }

      const clamped = Math.max(-1, Math.min(1, sample));
      this._buffer[this._writeIndex++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;

      if (this._writeIndex >= FRAME_SAMPLES) {
        const out = this._buffer;
        this.port.postMessage(out.buffer, [out.buffer]);
        this._buffer = new Int16Array(FRAME_SAMPLES);
        this._writeIndex = 0;
      }

      pos += ratio;
    }

    this._readPos = pos - len;
    this._lastSample = ch1 ? (ch0[len - 1] + ch1[len - 1]) * 0.5 : ch0[len - 1];
    return true;
  }
}

registerProcessor("khemify-pcm-processor", KhemifyPCMProcessor);
