import { Suspense } from "react";
import { SignIn } from "@clerk/nextjs";
import { AuthFrame } from "@/components/AuthFrame";

function SignInFallback() {
  return (
    <div
      className="flex h-[440px] w-full max-w-[400px] items-center justify-center rounded-[20px] text-[14px]"
      style={{
        backgroundColor: "var(--desk-white)",
        border: "1px solid var(--desk-rule)",
        color: "var(--desk-muted)",
      }}
    >
      Loading sign-in...
    </div>
  );
}

export default function SignInPage() {
  return (
    <AuthFrame mode="sign-in">
      <Suspense fallback={<SignInFallback />}>
        <SignIn />
      </Suspense>
    </AuthFrame>
  );
}
