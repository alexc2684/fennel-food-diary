import { forward } from "@/lib/site-client";
export const maxDuration = 60;
export const POST = (req: Request) => forward(req, "/api/web-connection");
