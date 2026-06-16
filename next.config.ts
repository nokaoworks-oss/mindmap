import type { NextConfig } from "next";

// 全レスポンスに付与するセキュリティヘッダ（クリックジャッキング/MIME sniffing/情報漏れ対策）。
// script-src 等の厳格 CSP は Next のインライン hydration を壊すため入れず、frame-ancestors のみ指定。
const securityHeaders = [
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
];

const nextConfig: NextConfig = {
  // Hide the floating "N" dev indicator (overlapped the bottom-left of the editor and
  // looked like a phantom white/red stripe).
  devIndicators: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
