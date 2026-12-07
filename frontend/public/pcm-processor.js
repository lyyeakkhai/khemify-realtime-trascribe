// Khemify Live AudioWorkletProcessor
// Captures raw microphone / tab audio at any browser sample rate (44.1 / 48 / 16 kHz),
// downsamples cleanly via linear interpolation to 16 kHz, 16-bit signed LE mono PCM,
// and emits 30 ms frames (480 samples = 960 bytes) via zero-copy transferable ArrayBuffers.

const TARGET_SAMPLE_RATE = 16000;
const FRAME_SAMPLES = 480; // 30 ms @ 16 kHz

class KhemifyPCMProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Int16Array(FRAME_SAMPLES);
    this._writeIndex = 0;
    this._ratio = sampleRate / TARGET_SAMPLE_RATE;
    this._readPos = 0;
    this._lastSample = 0;
    this._rmsSumSq = 0;
    this._rmsCount = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) {
      return true;
    }

    // Mix down to mono if stereo/multi-channel source (e.g., tab audio)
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

      // Clamp to [-1, 1] and quantize to 16-bit signed PCM
      const clamped = Math.max(-1, Math.min(1, sample));
      this._rmsSumSq += clamped * clamped;
      this._rmsCount++;

      this._buffer[this._writeIndex++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;

      if (this._writeIndex >= FRAME_SAMPLES) {
        const rms = Math.sqrt(this._rmsSumSq / Math.max(1, this._rmsCount));
        const out = this._buffer;
        this.port.postMessage({ pcm: out.buffer, rms }, [out.buffer]);
        this._buffer = new Int16Array(FRAME_SAMPLES);
        this._writeIndex = 0;
        this._rmsSumSq = 0;
        this._rmsCount = 0;
      }

      pos += ratio;
    }

    this._readPos = pos - len;
    this._lastSample = ch1 ? (ch0[len - 1] + ch1[len - 1]) * 0.5 : ch0[len - 1];
    return true;
  }
}

registerProcessor("khemify-pcm-processor", KhemifyPCMProcessor);
