export function POST() {
  return Response.json(
    { error: "Fennel now saves directly to your private database. Reload your diary to continue." },
    { status: 410, headers: { "Cache-Control": "no-store" } },
  );
}
