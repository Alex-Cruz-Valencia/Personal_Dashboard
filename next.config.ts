import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Docker image (Dockerfile) builds a self-contained server; Vercel builds stay exactly as before.
  ...(process.env.DASHBOARD_STANDALONE === "true" ? { output: "standalone" as const } : {}),
  // OAuth callbacks and Claude chat's sign-in carry short-lived codes and states; don't log their URLs.
  logging: { incomingRequests: { ignore: [/\/api\/auth\/fatsecret\/callback/, /\/api\/mcp\/oauth\//, /\/mcp\/approve/] } },
};

export default nextConfig;
