import { type ReactNode, ViewTransition } from "react";

const fade = { default: "none", segment: "segment-content" };

/** Only animate changes initiated by a SegmentedControl. Keep the controls
 * outside this boundary so the moving indicator stays live during the fade. */
export function SegmentContent({ children }: { children: ReactNode }) {
  return <ViewTransition default={fade}>{children}</ViewTransition>;
}
