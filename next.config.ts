import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Keep Next.js from writing its own blocks into AGENTS.md.
  agentRules: false,
  experimental: {
    agentFeedback: false,
  },
};

// Finds the request config in src/i18n/request.ts.
export default createNextIntlPlugin()(nextConfig);
