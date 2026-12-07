import { Suspense } from "react";
import { SubtitleScreen } from "@/components/SubtitleScreen";

async function ScreenRoomResolver({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  return <SubtitleScreen roomId={decodeURIComponent(roomId)} />;
}

export default function ScreenPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div
          className="flex h-dvh w-full items-end p-12 text-[16px]"
          style={{ backgroundColor: "var(--stage-bg)", color: "var(--stage-secondary)" }}
        >
          Connecting live display...
        </div>
      }
    >
      <ScreenRoomResolver params={params} />
    </Suspense>
  );
}
