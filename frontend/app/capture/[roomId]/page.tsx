import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { CaptureDesk } from "@/components/CaptureDesk";

async function CaptureRoomResolver({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  await auth.protect();
  const { roomId } = await params;
  return <CaptureDesk roomId={decodeURIComponent(roomId)} />;
}

export default function CapturePage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div
          className="flex min-h-dvh items-center justify-center text-[15px]"
          style={{ backgroundColor: "var(--desk-vellum)", color: "var(--desk-muted)" }}
        >
          Loading capture desk...
        </div>
      }
    >
      <CaptureRoomResolver params={params} />
    </Suspense>
  );
}
