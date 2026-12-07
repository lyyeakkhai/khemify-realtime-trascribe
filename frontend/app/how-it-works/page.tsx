import type { Metadata } from "next";
import { HowItWorksView } from "@/components/landing/HowItWorksView";

export const metadata: Metadata = {
  title: "How It Works — Khemify Live",
  description:
    "Explore the 16 kHz AudioWorklet, pure-Go WebSocket hub, streaming translation, Google Meet extension, and UTF-8 BOM .srt export pipeline.",
};

export default function HowItWorksPage() {
  return <HowItWorksView />;
}
