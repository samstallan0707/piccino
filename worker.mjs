// Backend entry point. No personal data is accessible until authentication is implemented.
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
  });
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/api/health") {
      if (request.method !== "GET") return json({error:"Method not allowed"}, 405);
      try {
        const result = await env.DB.prepare("SELECT 1 AS ok").first();
        if (result?.ok !== 1) return json({status:"unavailable",database:"unavailable"}, 503);
        return json({status:"ok",database:"connected"});
      } catch {
        return json({status:"unavailable",database:"unavailable"}, 503);
      }
    }
    if (path === "/api" || path.startsWith("/api/")) return json({error:"Not found"}, 404);
    return env.ASSETS.fetch(request);
  }
};
