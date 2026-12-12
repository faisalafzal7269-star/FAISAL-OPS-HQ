"use client";

import { signIn, signOut } from "next-auth/react";
import { Button } from "./ui";

export function GoogleSignInButton() {
  return (
    <Button className="w-full" onClick={() => signIn("google", { callbackUrl: "/" })} type="button">
      Continue with Google
    </Button>
  );
}

export function SignOutControl({ label = "Sign out", callbackUrl = "/login" }: { label?: string; callbackUrl?: string }) {
  return (
    <Button variant="secondary" onClick={() => signOut({ callbackUrl })} type="button">
      {label}
    </Button>
  );
}
