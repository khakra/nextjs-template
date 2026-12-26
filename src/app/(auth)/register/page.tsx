import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SocialOrEmailAuth } from "@/components/social-or-email-auth";
import { PREFERENCES_COOKIE_NAME, parsePreferences } from "@/lib/preferences";
import { getSession } from "@/lib/session";

export const metadata: Metadata = {
  title: "Sign up",
  robots: { index: false, follow: false },
};

// See the note in login/page.tsx — the session is resolved server-side so a
// signed-in visitor never downloads this route.
export default async function Page() {
  const session = await getSession();

  if (session?.user) {
    redirect("/dashboard");
  }

  const cookieStore = await cookies();
  const preferences = parsePreferences(
    cookieStore.get(PREFERENCES_COOKIE_NAME)?.value
  );

  return (
    <div className="bg-background flex h-dvh w-screen items-start justify-center pt-12 md:items-center md:pt-0">
      <SocialOrEmailAuth initialPreferences={preferences} pageType="register" />
    </div>
  );
}
