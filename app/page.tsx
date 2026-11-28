import Diary from "@/ui/Diary";
import { currentSession } from "@/lib/site-client";
export const dynamic = "force-dynamic";
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ signin?: string }>;
}) {
  if (await currentSession())
    return (
      <Diary
        initialDay={new Date().toISOString().slice(0, 10)}
        signedIn
        name=""
      />
    );
  const retry = (await searchParams).signin === "retry";
  return (
    <main className="signin-page">
      <section className="signin-card">
        <div className="signin-photo">
          <img
            src="/art/salmon-bowl.webp"
            alt="A salmon bowl with avocado and vegetables"
          />
        </div>
        <div className="signin-copy">
          <div className="wordmark">
            <img src="/icon-180.png" alt="" />
            Fennel<span>.</span>
          </div>
          <h1>
            Your food diary<span>.</span>
          </h1>
          <p>
            Log a meal by voice, photo, or food label. Keep track of your
            portions and macro goals in one private diary.
          </p>
          {retry && (
            <p role="alert" className="notice">
              That sign-in could not be completed. Start again in this browser.
            </p>
          )}
          <div className="signin-options">
            <a className="primary browser-signin" href="/signin-with-chatgpt">Continue with ChatGPT</a>
            <a className="text-action phone-signin" href="/phone">Use a sign-in code</a>
          </div>
        </div>
      </section>
    </main>
  );
}
