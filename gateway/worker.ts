import { handleWebRequest, type GatewayEnv } from "./handler";
import { createStorage, failure } from "./storage";
interface Env extends GatewayEnv {
  SHEET_ENCRYPTION_KEY?: string;
}
export default {
  async fetch(req: Request, env: Env) {
    try {
      const result = await handleWebRequest(req, env, createStorage(env));
      return result ?? new Response("Not found", { status: 404 });
    } catch (error) {
      return failure(error);
    }
  },
};
