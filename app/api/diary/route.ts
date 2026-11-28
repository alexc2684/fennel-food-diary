import { forward } from "@/lib/site-client";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const GET = (req: Request) => forward(req, "/api/web-diary");
export const POST = GET;
