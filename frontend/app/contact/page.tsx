import type { Metadata } from "next";
import { ContactView } from "@/components/landing/ContactView";

export const metadata: Metadata = {
  title: "Enterprise & Early Access — Khemify Live",
  description:
    "Launch Khemify Live Studio immediately or prepare a custom deployment brief for dedicated Singapore hosting and Khmer–English conference rooms.",
};

export default function ContactPage() {
  return <ContactView />;
}
