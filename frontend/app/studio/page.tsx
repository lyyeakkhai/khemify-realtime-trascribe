import { auth } from "@clerk/nextjs/server";
import { SessionLauncher } from "@/components/SessionLauncher";

export default async function StudioPage() {
  await auth.protect();
  return <SessionLauncher />;
}
