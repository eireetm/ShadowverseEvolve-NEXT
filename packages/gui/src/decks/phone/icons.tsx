// The line icons of the phone's deck builder, in the text's color.
import type { ReactNode } from "react";

const ICONS = {
  back: <path d="M15 5l-7 7 7 7" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3.4" />,
  minus: <path d="M6 12h12" />,
  plus: <path d="M12 6v12M6 12h12" />,
  filter: <path d="M4 6h16M7 12h10M10 18h4" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  leader: (
    <>
      <circle cx="12" cy="8.5" r="4" />
      <path d="M4.500 20.500c.8-4.300 3.800-6.500 7.500-6.500s6.700 2.200 7.500 6.500" />
    </>
  ),
  cost: <path d="M4 19.500h16M6.500 16v-3M12 16V9M17.500 16V4.500" />,
  type: <path d="M4 6h11M4 12h8M4 18h5M18.500 6v12M15.500 15l3 3 3-3" />,
  text: <path d="M5 6.500V5h14v1.500M12 5v14M9.500 19h5" />,
  empty: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M6.500 6.500l11 11" />
    </>
  ),
  open: <path d="M3.500 18.500v-13h6l2 2.500h9v10.500z" />,
  add: <path d="M6 3.500h8l4 4v13H6zM12 10.500v6M9 13.500h6" />,
  copy: <path d="M8.500 8.500h11v11h-11zM15.500 8.500v-4h-11v11h4" />,
  trash: <path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l1 13h9l1-13M10.500 11v5M13.500 11v5" />,
  code: <path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.500 6l-3 12" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="sve-pb-svg" viewBox="0 0 24 24" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}
