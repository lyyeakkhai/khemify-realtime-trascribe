import { auth } from "@clerk/nextjs/server";
import { DictionaryManager } from "@/components/DictionaryManager";

export default async function DictionaryPage() {
  await auth.protect();
  return <DictionaryManager />;
}
