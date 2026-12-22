/** A pool tile's copies in the deck: of this printing, and of the card when other printings of it are in too ("(3)"). */
export function PoolCount({ own, total }: { own: number; total: number }) {
  if (own === 0) return <span className="sve-pool-count sve-pool-count-other">({total})</span>;
  return <span className="sve-pool-count">{own === total ? `×${own}` : `×${own} (${total})`}</span>;
}
