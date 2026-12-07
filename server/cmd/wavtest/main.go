package main

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"math"
	"os"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"

	"khemify-live/internal/protocol"
)

func main() {
	serverURL := flag.String("url", "ws://localhost:8080", "Base WebSocket URL of Khemify Live server")
	roomID := flag.String("room", "bench-01", "Target room ID")
	wavPath := flag.String("wav", "", "Optional 16 kHz, 16-bit mono WAV file to stream (generates synthetic speech-like tone if omitted)")
	durationSec := flag.Int("duration", 6, "Synthetic audio duration in seconds when -wav is omitted")
	chunkMS := flag.Int("chunk-ms", 30, "PCM frame cadence in milliseconds (20-40ms)")
	flag.Parse()

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	pcm, err := loadOrSynthesizePCM(*wavPath, *durationSec)
	if err != nil {
		log.Fatalf("load PCM failed: %v", err)
	}

	base := strings.TrimRight(*serverURL, "/")
	screenURL := fmt.Sprintf("%s/ws/screen/%s", base, *roomID)
	ingestURL := fmt.Sprintf("%s/ws/ingest/%s", base, *roomID)

	screenConn, _, err := websocket.Dial(ctx, screenURL, nil)
	if err != nil {
		log.Fatalf("dial screen %s: %v", screenURL, err)
	}
	defer screenConn.CloseNow()

	ingestConn, _, err := websocket.Dial(ctx, ingestURL, nil)
	if err != nil {
		log.Fatalf("dial ingest %s: %v", ingestURL, err)
	}
	defer ingestConn.CloseNow()

	var (
		mu         sync.Mutex
		asrLats    []int64
		ttftLats   []int64
		totalLats  []int64
		renderLats []int64
		finalCount int
		partialCnt int
	)

	readerDone := make(chan struct{})
	go func() {
		defer close(readerDone)
		for {
			_, data, err := screenConn.Read(ctx)
			if err != nil {
				return
			}
			t3 := time.Now().UnixMilli()
			var sub protocol.SubtitleMessage
			if err := json.Unmarshal(data, &sub); err != nil || sub.Type != protocol.TypeSubtitle || sub.Replay {
				continue
			}

			mu.Lock()
			if sub.Status == protocol.SubtitleFinal {
				finalCount++
			} else {
				partialCnt++
			}
			if sub.ASRLatencyMS > 0 {
				asrLats = append(asrLats, sub.ASRLatencyMS)
			}
			if sub.TTFTMS > 0 {
				ttftLats = append(ttftLats, sub.TTFTMS)
			}
			if sub.LatencyMS > 0 {
				totalLats = append(totalLats, sub.LatencyMS)
			}
			if sub.T0MS > 0 && t3 >= sub.T0MS && sub.TranslatedText != "" {
				renderLats = append(renderLats, t3-sub.T0MS)
			}
			mu.Unlock()

			fmt.Printf("[%s] %-7s asr=%3dms ttft=%3dms e2e=%3dms | %s => %s\n",
				sub.SegmentID, sub.Status, sub.ASRLatencyMS, sub.TTFTMS, t3-sub.T0MS, sub.SourceText, sub.TranslatedText)
		}
	}()

	bytesPerFrame := (*chunkMS) * 32 // 16kHz * 2 bytes / 1000ms
	ticker := time.NewTicker(time.Duration(*chunkMS) * time.Millisecond)
	defer ticker.Stop()

	fmt.Printf("Streaming %d bytes (%0.1fs) into %s in %dms frames...\n", len(pcm), float64(len(pcm))/32000.0, ingestURL, *chunkMS)
	for offset := 0; offset < len(pcm); offset += bytesPerFrame {
		end := offset + bytesPerFrame
		if end > len(pcm) {
			end = len(pcm)
		}
		<-ticker.C
		if err := ingestConn.Write(ctx, websocket.MessageBinary, pcm[offset:end]); err != nil {
			log.Fatalf("write PCM frame: %v", err)
		}
	}

	// Send explicit stop control frame and allow final flush.
	_ = ingestConn.Write(ctx, websocket.MessageText, []byte(`{"type":"control","action":"stop"}`))
	time.Sleep(1500 * time.Millisecond)
	cancel()
	<-readerDone

	mu.Lock()
	defer mu.Unlock()
	fmt.Println("\n--- Khemify Live Benchmark Summary ---")
	fmt.Printf("Events received: %d partials, %d finals\n", partialCnt, finalCount)
	printStat("ASR (t1-t0)          ", asrLats)
	printStat("Translation TTFT     ", ttftLats)
	printStat("Server Pipeline      ", totalLats)
	printStat("End-to-End (t3-t0)   ", renderLats)
}

func loadOrSynthesizePCM(wavPath string, durationSec int) ([]byte, error) {
	if wavPath != "" {
		raw, err := os.ReadFile(wavPath)
		if err != nil {
			return nil, err
		}
		if len(raw) > 44 && string(raw[:4]) == "RIFF" {
			// Scan for "data" subchunk cleanly.
			for i := 12; i+8 < len(raw); {
				chunkID := string(raw[i : i+4])
				chunkSize := int(binary.LittleEndian.Uint32(raw[i+4 : i+8]))
				if chunkID == "data" {
					start := i + 8
					end := start + chunkSize
					if end > len(raw) {
						end = len(raw)
					}
					return raw[start:end], nil
				}
				if chunkSize < 0 {
					break
				}
				i += 8 + chunkSize
			}
			return raw[44:], nil
		}
		return raw, nil
	}

	// Synthesize alternating voiced tone (2.5s) and silence (1.0s) bursts at 16kHz 16-bit mono.
	totalSamples := durationSec * 16000
	out := make([]byte, totalSamples*2)
	for i := 0; i < totalSamples; i++ {
		t := float64(i) / 16000.0
		phaseInCycle := math.Mod(t, 3.6)
		var sample int16
		if phaseInCycle < 2.6 {
			val := 0.25 * math.Sin(2*math.Pi*220*t)
			sample = int16(val * 32767)
		}
		binary.LittleEndian.PutUint16(out[i*2:i*2+2], uint16(sample))
	}
	return out, nil
}

func printStat(label string, vals []int64) {
	if len(vals) == 0 {
		fmt.Printf("%s: n/a\n", label)
		return
	}
	cp := make([]int64, len(vals))
	copy(cp, vals)
	sort.Slice(cp, func(i, j int) bool { return cp[i] < cp[j] })
	p50 := cp[len(cp)/2]
	p95Idx := int(math.Ceil(float64(len(cp))*0.95)) - 1
	if p95Idx < 0 {
		p95Idx = 0
	}
	if p95Idx >= len(cp) {
		p95Idx = len(cp) - 1
	}
	fmt.Printf("%s: p50=%dms  p95=%dms  max=%dms  (n=%d)\n", label, p50, cp[p95Idx], cp[len(cp)-1], len(cp))
}
