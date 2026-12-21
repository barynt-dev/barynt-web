import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const nextConfig: NextConfig = {
  output: "standalone",
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          // Observe first: editors embed external content and object storage
          // origins are configurable per installation.
          {
            key: "Content-Security-Policy-Report-Only",
            value:
              "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; img-src 'self' data: blob: https:; connect-src 'self' https:; frame-src 'self' https:",
          },
        ],
      },
    ];
  },
  // Lets modules `@use "breakpoints"` (styles/breakpoints.scss) without
  // relative-path chains.
  sassOptions: { loadPaths: [path.join(process.cwd(), "styles")] },
  // Dev only: Next blocks its client chunks (and HMR) for any origin other
  // than localhost. Opened from an emulator/phone via the LAN IP, React then
  // never hydrates — inputs render but state never updates, so a button that
  // is `disabled` until an email is typed stays disabled forever. Every
  // private range a home or office LAN hands out (a Fritz!Box is
  // 192.168.178.x, not 192.168.0.x), plus mDNS names.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*", "*.local"],
  // GitHub Codespaces' port forwarding — and VS Code's own (dev tunnels,
  // `*.devtunnels.ms`) — rewrites the `Origin` header to `localhost:<port>`
  // but sets `X-Forwarded-Host` to the public host, so Next's Server Actions
  // CSRF check sees the mismatch and aborts every action ("Invalid Server
  // Actions request"), the sign-in form's included. Only inside a Codespace
  // (`CODESPACES=true`) or under `next dev`, so production keeps the strict
  // same-origin check.
  ...((process.env.CODESPACES === "true" ||
    process.env.NODE_ENV === "development") && {
    experimental: {
      serverActions: { allowedOrigins: ["localhost:3000"] },
    },
  }),
  images: {
    remotePatterns: [{ hostname: "www.gravatar.com" }],
  },
  // Next's file tracing misses both of these because neither is a static
  // import it can see: `lib/generated/prisma` is produced by `prisma
  // generate` (gitignored, not source Next scans), and the pg-*/@prisma/
  // client-* entries are hash-named node_modules symlinks that work around
  // the Turbopack+Bun externals bug (scripts/fix-turbopack-bun-externals.ts)
  // — the compiled server bundle requires them by that literal hashed name,
  // but nft's static analysis never resolves it back to the real packages.
  // Without this, `output: "standalone"` silently ships a server that
  // crashes on its first Prisma query. Deliberately NOT including the
  // `prisma` CLI package here — it drags in ~200MB of engine binaries
  // (schema engine, Prisma Studio) that the running app never needs;
  // `prisma migrate deploy` runs from its own isolated install under
  // /opt/migrate in the image (see the Dockerfile and docker/entrypoint.sh).
  outputFileTracingIncludes: {
    "/*": [
      "lib/generated/prisma/**/*",
      // The release notes the in-app window shows (lib/releases).
      "releases/**/*",
      "node_modules/pg-*/**/*",
      "node_modules/@prisma/client-*/**/*",
    ],
  },
  // The MCP/OAuth authorization spec (RFC 9728, RFC 8414) mandates these
  // exact `/.well-known/...` paths — but the App Router silently never
  // registers a route under a literally dot-prefixed folder (`app/.well-known/`
  // is treated like `.git`/`.next`, invisible to the router), and every
  // other top-level path here falls through to `app/[locale]/...`, which
  // 404s trying to read ".well-known" as a locale. Rewriting to real routes
  // under `app/api/oauth/well-known/` (a path shape the router does
  // register, and one `proxy.ts`'s matcher already excludes as `/api/*`)
  // is what actually exposes them at the spec-required URLs.
  async rewrites() {
    return [
      {
        source: "/.well-known/oauth-protected-resource",
        destination: "/api/oauth/well-known/protected-resource",
      },
      {
        source: "/.well-known/oauth-authorization-server",
        destination: "/api/oauth/well-known/authorization-server",
      },
      // RFC 9116, same reason (BARY-262).
      {
        source: "/.well-known/security.txt",
        destination: "/api/security-txt",
      },
    ];
  },
};

export default withNextIntl(nextConfig);
