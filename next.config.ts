import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Hide the floating "N" dev indicator (overlapped the bottom-left of the editor and
  // looked like a phantom white/red stripe).
  devIndicators: false,
};

export default nextConfig;
