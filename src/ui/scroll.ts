export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

// Scroll a scrollable container so the element is visible, without moving the page.
// `center` puts the element in the middle; otherwise it only moves if the element is clipped.
export function scrollWithin(container: HTMLElement, el: HTMLElement, center = false): void {
  const box = container.getBoundingClientRect();
  const item = el.getBoundingClientRect();
  const offset = item.top - box.top + container.scrollTop;
  let top: number | null = null;
  if (center) {
    top = offset - (container.clientHeight - item.height) / 2;
  } else if (item.top < box.top + 8) {
    top = offset - 8;
  } else if (item.bottom > box.bottom - 8) {
    top = offset - container.clientHeight + item.height + 8;
  }
  if (top === null) return;
  container.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion() ? "auto" : "smooth" });
}
