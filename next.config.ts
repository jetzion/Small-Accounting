import type { NextConfig } from "next";

/** Sent on every response: no framing (clickjacking), no MIME sniffing, HTTPS only, minimal referrer. */
const securityHeaders = (framing: "none" | "self") => [
  { key: "Content-Security-Policy", value: `frame-ancestors '${framing}'` },
  { key: "X-Frame-Options", value: framing === "none" ? "DENY" : "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  experimental: {
    // Receipt uploads are up to 4 MB; Vercel caps request bodies at 4.5 MB.
    serverActions: { bodySizeLimit: "4.5mb" },
  },
  headers: async () => [
    // Receipt files may be framed by the app's own pages (PDF preview); nothing else may be framed.
    { source: "/:path((?!receipts/[^/]+/file$).*)", headers: securityHeaders("none") },
    { source: "/receipts/:id/file", headers: securityHeaders("self") },
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
