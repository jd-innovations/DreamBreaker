import {
  CalendarDays,
  Handshake,
  Home,
  MessagesSquare,
  Medal,
  Trophy,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  to: "/" | "/get-involved";
  /** Section of the home page to scroll to. */
  hash?: string;
  label: string;
  icon: LucideIcon;
};

export const NAV_ITEMS: NavItem[] = [
  { to: "/", hash: "top", label: "Home", icon: Home },
  { to: "/", hash: "results", label: "Results", icon: Trophy },
  { to: "/", hash: "rankings", label: "Rankings", icon: Medal },
  { to: "/", hash: "feed", label: "Feed", icon: MessagesSquare },
  { to: "/", hash: "events", label: "Events", icon: CalendarDays },
  { to: "/get-involved", label: "Join", icon: Handshake },
];
