// A press that was something else than a click (a long press that reads a card, a card dragged to another place): the click
// the browser makes of it when it ends, wherever that lands, does nothing. The next press is a new one.
export function swallowClick(): void {
  const stop = () => {
    window.clearTimeout(timer);
    window.removeEventListener("click", swallow, true);
    window.removeEventListener("pointerdown", stop, true);
  };
  const swallow = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    stop();
  };
  const timer = window.setTimeout(stop, 800);
  window.addEventListener("click", swallow, true);
  window.addEventListener("pointerdown", stop, true);
}
