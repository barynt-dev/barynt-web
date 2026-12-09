"use client";

import styles from "./scrollFade.module.scss";

/**
 * Fades the edge of a sideways-scrolling row where there is more to scroll
 * to — a hidden scrollbar leaves no other hint.
 *
 * A ref callback, not a hook: it keeps `data-fade-start`/`data-fade-end` up
 * to date on whatever element it is given, which also needs
 * `scrollFadeClass`.
 */
export function scrollFade(element: HTMLElement | null) {
  if (!element || typeof ResizeObserver === "undefined") return;
  const update = () => {
    const room = element.scrollWidth - element.clientWidth;
    element.toggleAttribute("data-fade-start", element.scrollLeft > 1);
    element.toggleAttribute("data-fade-end", room - element.scrollLeft > 1);
  };
  // The row's own width and its children's: either changes what fits.
  const resize = new ResizeObserver(update);
  const watch = () => {
    resize.disconnect();
    resize.observe(element);
    for (const child of element.children) resize.observe(child);
    update();
  };
  const mutation = new MutationObserver(watch);
  mutation.observe(element, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  element.addEventListener("scroll", update, { passive: true });
  watch();
  return () => {
    element.removeEventListener("scroll", update);
    mutation.disconnect();
    resize.disconnect();
  };
}

export const scrollFadeClass = styles.scroller;

/** `scrollFade` for a server component, which can't pass a ref itself. */
export function ScrollFade({
  as: Tag = "div",
  className,
  ...rest
}: React.HTMLAttributes<HTMLElement> & { as?: "div" | "nav" }) {
  return (
    <Tag
      ref={scrollFade}
      className={[scrollFadeClass, className].filter(Boolean).join(" ")}
      {...rest}
    />
  );
}
