import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  headers: async () => [{
    source: "/:path*",
    headers: [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      // Receipt and card links carry a secret token, so never pass the address on to other sites.
      { key: "Referrer-Policy", value: "same-origin" },
    ],
  }],
};
export default config;
