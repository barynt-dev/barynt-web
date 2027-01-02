import type { MetadataRoute } from "next";

/**
 * The web app manifest (BARY-350): with it, Chrome on Android offers
 * "Install" (its own window without the browser bar, an entry among the
 * apps) instead of only a shortcut, and iOS opens the home-screen icon as
 * an app. Served at `/manifest.webmanifest` with its `<link>` added by
 * Next; the proxy lets files with an extension through without a session,
 * so the manifest and icons load on the login page too. Installing needs
 * HTTPS (or localhost).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Barynt",
    short_name: "Barynt",
    description: "Open source issue tracker",
    // Leads on to the person's start page, or the sign-in.
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0c1518",
    theme_color: "#0c1518",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
