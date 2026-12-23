import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { useSubmitLock } from "@/lib/utils/useSubmitLock";

// Two presses before React re-renders: the second must not get through.
function Probe({ pending }: { pending: boolean }) {
  const lock = useSubmitLock(pending);
  return <>{`${lock.acquire()},${lock.acquire()}`}</>;
}

describe("useSubmitLock (BARY-318)", () => {
  it("lets only the first of two quick presses through", () => {
    expect(renderToStaticMarkup(<Probe pending={false} />)).toBe("true,false");
  });

  it("lets nothing through while a submit is pending", () => {
    expect(renderToStaticMarkup(<Probe pending />)).toBe("false,false");
  });
});
