import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  outputFileTracingIncludes: {
    "/api/invoices/[id]/pdf": [
      "./src/app/fonts/pdf/**/*",
      "./src/app/fonts/Inter-Variable.ttf",
    ],
    "/api/public-invoices/[token]/pdf": [
      "./src/app/fonts/pdf/**/*",
      "./src/app/fonts/Inter-Variable.ttf",
    ],
  },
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
