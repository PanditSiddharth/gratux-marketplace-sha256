/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Mongoose uses dynamic requires and the AWS SDK is large; keep both outside
  // the server bundle.
  serverExternalPackages: ["mongoose", "@aws-sdk/client-s3"],
  experimental: {
    // Admin uploads are Route Handler requests, so this limit only applies to
    // Server Actions. Kept at the Vercel function body limit for future actions.
    serverActions: { bodySizeLimit: "4.5mb" },
  },
  async headers() {
    return [
      {
        source: "/admin/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
