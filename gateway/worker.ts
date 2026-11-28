import { handleWebRequest, type GatewayEnv } from "./handler";
import { createStorage, failure } from "./storage";
export default {
  async fetch(req: Request, env: GatewayEnv) {
    try {
      const result = await handleWebRequest(req, env, createStorage(env));
      return result ?? new Response("Not found", { status: 404 });
    } catch (error) {
      return failure(error);
    }
  },
};
