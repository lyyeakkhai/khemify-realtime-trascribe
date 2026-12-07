import type { Metadata } from "next";
import { LanguagesView } from "@/components/landing/LanguagesView";

export const metadata: Metadata = {
  title: "Khmer & Bilingual AI — Khemify Live",
  description:
    "Discover how Khemify Live handles Khmer–English code-switching, coeng-safe Kantumruy Pro typography, and server-synced meeting glossaries.",
};

export default function LanguagesPage() {
  return <LanguagesView />;
}
