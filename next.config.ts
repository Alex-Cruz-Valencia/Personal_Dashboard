import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // OAuth callbacks and Claude chat's sign-in carry short-lived codes and states; don't log their URLs.
  logging: { incomingRequests: { ignore: [/\/api\/auth\/fatsecret\/callback/, /\/api\/mcp\/oauth\//, /\/mcp\/approve/] } },
};

export default nextConfig;
