"use client";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

/**
 * Signs out with a full page load. A client-side navigation would leave
 * previously visited pages (kept hidden by React Activity) in the document.
 */
export function SignOutButton() {
  async function signOut() {
    await authClient.signOut();
    window.location.assign("/login");
  }
  return (
    <Button variant="outline" onClick={signOut}>
      Sign out
    </Button>
  );
}
