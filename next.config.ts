import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Project guidance lives in CLAUDE.md, so stop `next dev` generating AGENTS.md.
  agentRules: false,
};

export default nextConfig;
