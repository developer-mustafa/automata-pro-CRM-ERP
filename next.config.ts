import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typedRoutes: true,
  serverExternalPackages: ["exceljs", "pg", "ws"],
};

export default nextConfig;
