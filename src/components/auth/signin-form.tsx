"use client";

import { Suspense, useState } from "react";
import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GoogleButton } from "@/components/auth/google-button";
import { PasswordField } from "@/components/auth/password-field";

export function SignInForm() {
  return (
    <Suspense>
      <SignInFormInner />
    </Suspense>
  );
}

function SignInFormInner() {
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/dashboard";
  const error = searchParams.get("error");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    await signIn("credentials", { email, password, callbackUrl });
    setLoading(false);
  }

  return (
    <div className="mx-auto w-full max-w-sm">
      <div className="text-center lg:text-left">
        <h1
          className="text-[1.75rem] font-bold leading-tight tracking-tight text-gray-900 min-[380px]:text-3xl"
          style={{ fontFamily: "var(--font-dosis), sans-serif" }}
        >
          Welcome back
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#4a4754] sm:text-base">
          Sign in to keep your referral programs growing.
        </p>
      </div>

      <div className="mt-6 sm:mt-8">
        <GoogleButton callbackUrl={callbackUrl} label="Sign in with Google" />
      </div>

      <div className="my-5 flex items-center gap-3 sm:my-6">
        <span className="h-px flex-1 bg-gray-200" />
        <span className="text-[11px] font-medium uppercase tracking-wide text-gray-400 sm:text-xs">
          or email
        </span>
        <span className="h-px flex-1 bg-gray-200" />
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-600">
          Invalid email or password. Please try again.
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@example.com"
            className="h-11 text-base"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="password">Password</Label>
            <Link
              href="/forgot-password"
              className="min-h-11 text-sm text-[#FF5C62] hover:underline sm:min-h-0"
            >
              Forgot password?
            </Link>
          </div>
          <PasswordField
            id="password"
            autoComplete="current-password"
            className="h-11 text-base"
            value={password}
            onValueChange={setPassword}
            required
          />
        </div>

        <Button
          type="submit"
          className="h-11 w-full bg-[#D63A40] text-base font-semibold hover:bg-[#B83239]"
          disabled={loading}
        >
          {loading ? "Signing in…" : "Sign in"}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-[#4a4754]">
        Don&apos;t have an account?{" "}
        <Link
          href="/signup"
          className="font-medium text-[#FF5C62] hover:underline"
        >
          Create account
        </Link>
      </p>
    </div>
  );
}
