// How the cards of the phone's deck builder fit side by side, and how its lists keep a card in sight (PhoneBuilder.tsx).

/** Cards side by side: none narrower than `least`, `gap` apart, and never fewer than `fewest` (pixels). */
export interface CardFit {
  least: number;
  gap: number;
  fewest: number;
}

/** The deck above the pool (held upright): small, so a whole deck shows at once on most phones. */
export const DECK_FIT: CardFit = { least: 48, gap: 5, fewest: 7 };
/** The pool, held upright and sideways. */
export const POOL_FIT: Record<"portrait" | "landscape", CardFit> = {
  portrait: { least: 78, gap: 7, fewest: 3 },
  landscape: { least: 60, gap: 6, fewest: 4 },
};

/** As many cards side by side as fit in `width`, and each one's width: whole pixels, so their numbers stay sharp. */
export function fitCards(width: number, { least, gap, fewest }: CardFit): { columns: number; card: number } {
  const columns = Math.max(fewest, Math.floor((width + gap) / (least + gap)));
  return { columns, card: Math.max(1, Math.floor((width - (columns - 1) * gap) / columns)) };
}

/** How far a list (its height, how far it is scrolled) has to be scrolled to show an item whole, moving no more than needed. */
export function scrollToShow(list: { height: number; scrolled: number }, item: { top: number; height: number }, margin = 4): number {
  if (item.top - margin < list.scrolled) return Math.max(0, item.top - margin);
  const end = item.top + item.height + margin;
  // An item taller than the list: its top.
  return end > list.scrolled + list.height ? Math.min(end - list.height, item.top - margin) : list.scrolled;
}

/** Scrolls the list an item is in (data-scroller), and nothing around it, so that the item shows whole. */
export function keepInSight(item: Element | null | undefined): void {
  const list = item?.closest("[data-scroller]");
  if (!item || !list) return;
  const box = item.getBoundingClientRect();
  const top = box.top - list.getBoundingClientRect().top + list.scrollTop;
  list.scrollTop = scrollToShow({ height: list.clientHeight, scrolled: list.scrollTop }, { top, height: box.height });
}
