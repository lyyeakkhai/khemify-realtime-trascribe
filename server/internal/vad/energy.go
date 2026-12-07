package vad

import (
	"encoding/binary"
	"math"
	"sync"
)

const (
	// BytesPerMillisecond for 16 kHz, 16-bit mono PCM (16000 samples/s * 2 bytes / 1000 ms).
	BytesPerMillisecond = 32
)

// EnergyGate is a lightweight, zero-CGO RMS voice activity gate with a pre-roll ring buffer.
// When disabled, Process passes every PCM frame straight through unchanged.
type EnergyGate struct {
	mu           sync.Mutex
	enabled      bool
	thresholdDB  float64
	preRollBytes int
	hangoverMS   int

	inSpeech       bool
	silenceAccMS   int
	preRollBuf     [][]byte
	preRollCurrent int
}

// NewEnergyGate creates a pure-Go RMS gate with configurable dBFS threshold, pre-roll, and hangover.
func NewEnergyGate(enabled bool, thresholdDB float64, preRollMS, hangoverMS int) *EnergyGate {
	if preRollMS < 0 {
		preRollMS = 0
	}
	if hangoverMS < 0 {
		hangoverMS = 0
	}
	return &EnergyGate{
		enabled:      enabled,
		thresholdDB:  thresholdDB,
		preRollBytes: preRollMS * BytesPerMillisecond,
		hangoverMS:   hangoverMS,
	}
}

// ComputeDBFS computes the RMS level in dBFS for 16-bit little-endian mono PCM.
func ComputeDBFS(pcm []byte) float64 {
	samples := len(pcm) / 2
	if samples == 0 {
		return -96.0
	}
	var sumSq float64
	for i := 0; i < samples*2; i += 2 {
		s := int16(binary.LittleEndian.Uint16(pcm[i : i+2]))
		norm := float64(s) / 32768.0
		sumSq += norm * norm
	}
	rms := math.Sqrt(sumSq / float64(samples))
	if rms <= 1e-9 {
		return -96.0
	}
	db := 20.0 * math.Log10(rms)
	if db < -96.0 {
		return -96.0
	}
	return db
}

// Process evaluates one incoming PCM chunk and returns 0 or more PCM chunks to forward to ASR.
// On speech onset, buffered pre-roll chunks are returned first so leading consonants aren't clipped.
func (g *EnergyGate) Process(pcm []byte) ([][]byte, float64) {
	db := ComputeDBFS(pcm)
	if !g.enabled {
		return [][]byte{pcm}, db
	}

	g.mu.Lock()
	defer g.mu.Unlock()

	frameMS := len(pcm) / BytesPerMillisecond
	if frameMS <= 0 {
		frameMS = 1
	}

	if db >= g.thresholdDB {
		g.silenceAccMS = 0
		if !g.inSpeech {
			g.inSpeech = true
			out := make([][]byte, 0, len(g.preRollBuf)+1)
			out = append(out, g.preRollBuf...)
			out = append(out, pcm)
			g.preRollBuf = nil
			g.preRollCurrent = 0
			return out, db
		}
		return [][]byte{pcm}, db
	}

	// Below threshold
	if g.inSpeech {
		g.silenceAccMS += frameMS
		if g.silenceAccMS <= g.hangoverMS {
			return [][]byte{pcm}, db
		}
		g.inSpeech = false
		g.silenceAccMS = 0
	}

	// Store a copy in the pre-roll ring buffer
	if g.preRollBytes > 0 {
		cp := make([]byte, len(pcm))
		copy(cp, pcm)
		g.preRollBuf = append(g.preRollBuf, cp)
		g.preRollCurrent += len(cp)
		for g.preRollCurrent > g.preRollBytes && len(g.preRollBuf) > 1 {
			g.preRollCurrent -= len(g.preRollBuf[0])
			g.preRollBuf = g.preRollBuf[1:]
		}
	}

	return nil, db
}

// Reset clears pre-roll and speech state.
func (g *EnergyGate) Reset() {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.inSpeech = false
	g.silenceAccMS = 0
	g.preRollBuf = nil
	g.preRollCurrent = 0
}
