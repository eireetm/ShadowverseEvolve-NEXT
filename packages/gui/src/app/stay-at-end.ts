// A list whose newest line is its last (the log, the chat): while it shows its end, it stays there when it is made shorter
// or longer (on a phone held upright a finger drags the drawer they are in, game/phone/PortraitLog.tsx, and the keyboard
// makes the page shorter).
import { useLayoutEffect, useRef, type UIEvent } from "react";

export function useStayAtEnd() {
  const list = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  /** The height its place was seen at: a scroll event that comes with another one says nothing about it. */
  const height = useRef(0);
  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      if (atEnd.current) element.scrollTop = element.scrollHeight;
      height.current = element.clientHeight;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const onScroll = ({ currentTarget: e }: UIEvent<HTMLDivElement>) => {
    if (e.clientHeight === height.current) atEnd.current = e.scrollHeight - e.scrollTop - e.clientHeight < 4;
  };
  /** Scroll it to a place, or (null) to its end. */
  const scrollTo = (place: number | null) => {
    atEnd.current = place === null;
    if (list.current) list.current.scrollTop = place ?? list.current.scrollHeight;
  };
  return { list, onScroll, scrollTo };
}
