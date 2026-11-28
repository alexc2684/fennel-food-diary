import { redirect } from "next/navigation";
import { currentSession, siteOrigin } from "@/lib/site-client";
import { PhoneSignIn } from "@/ui/PhoneSignIn";

export const dynamic = "force-dynamic";

export default async function Phone({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentSession()) redirect("/");
  const { error } = await searchParams;
  const message = error === "code"
    ? "That code is invalid, expired, or already used. Check the code or create a new one."
    : error === "service"
      ? "Fennel couldn’t reach your diary. Try again. If the code has expired, create a new one."
      : "";
  return (
    <main className="signin-page">
      <section className="phone-card">
        <a href="/" className="wordmark"><img src="/icon-180.png" alt="" />Fennel.</a>
        <h1>Sign in with a code</h1>
        <PhoneSignIn issuer={new URL("/web/phone", siteOrigin()).href} message={message} />
      </section>
    </main>
  );
}
