import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dans Docker, produire le serveur autonome. En local, conserver next start.
  output: process.env.DOCKER_BUILD === "1" ? "standalone" : undefined,
  devIndicators: false,
};

export default nextConfig;
