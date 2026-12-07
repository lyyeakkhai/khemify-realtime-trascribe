import { Suspense } from "react";
import { SignUp } from "@clerk/nextjs";
import { AuthFrame } from "@/components/AuthFrame";

function SignUpFallback() {
  return (
    <div
      className="flex h-[480px] w-full max-w-[400px] items-center justify-center rounded-[20px] text-[14px]"
      style={{
        backgroundColor: "var(--desk-white)",
        border: "1px solid var(--desk-rule)",
        color: "var(--desk-muted)",
      }}
    >
      Loading sign-up...
    </div>
  );
}

export default function SignUpPage() {
  return (
    <AuthFrame mode="sign-up">
      <Suspense fallback={<SignUpFallback />}>
        <SignUp />
      </Suspense>
    </AuthFrame>
  );
}
