import { currentSession, siteRequest, reply } from "@/lib/site-client";
import { searchFoods } from "@/lib/foods";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.trim();
  const session = await currentSession();
  if (!session) return reply({ error: "Sign in to search foods." }, 401);
  if (!q || q.length < 2 || q.length > 120)
    return reply({ error: "Enter 2 to 120 characters." }, 400);
  try {
    const auth = await siteRequest("/api/web-session", "GET", session);
    if (!auth.ok)
      return reply(
        { error: "Unable to verify your session." },
        auth.status === 401 ? 401 : 503,
      );
    return reply(await searchFoods(q));
  } catch {
    return reply({ error: "Food lookup is unavailable." }, 503);
  }
}
