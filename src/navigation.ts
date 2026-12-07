import {
  Brain,
  HardDrive,
  Home,
  MessageSquare,
  Repeat,
  Route,
  Settings,
  Sparkles,
  Terminal,
  Wifi,
  Wrench,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type NavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  dev?: boolean;
  admin?: boolean;
};

export type NavGroup = { title: string; items: NavItem[] };

/** Source unique de la navigation : coque, palette de commandes, titres. */
export const NAV_GROUPS: NavGroup[] = [
  {
    title: "Pilotage",
    items: [
      { to: "/", label: "Accueil", icon: Home, end: true },
      { to: "/missions", label: "Missions", icon: Route },
      { to: "/miles", label: "Conversation", icon: MessageSquare },
    ],
  },
  {
    title: "Mémoire",
    items: [
      { to: "/memoire", label: "Mémoire", icon: Brain },
      { to: "/routines", label: "Routines", icon: Repeat },
    ],
  },
  {
    title: "Système",
    items: [
      { to: "/boitier", label: "Boîtier", icon: HardDrive },
      { to: "/ia", label: "Fournisseurs IA", icon: Sparkles },
      { to: "/reglages", label: "Réglages", icon: Settings },
      { to: "/reseau", label: "Réseau", icon: Wifi, admin: true },
    ],
  },
  {
    title: "Développeur",
    items: [
      { to: "/journal", label: "Journal", icon: Terminal, dev: true },
      { to: "/developpeur", label: "Outils développeur", icon: Wrench, dev: true },
    ],
  },
];

export const ACCOUNT_ITEM: NavItem = {
  to: "/decouvrir",
  label: "Connecter la box",
  icon: Sparkles,
};

export const PRESENTATION_ITEM: NavItem = {
  to: "/presentation",
  label: "Présentation",
  icon: Sparkles,
};

export function navFor(admin: boolean, dev: boolean): NavGroup[] {
  return NAV_GROUPS.map((group) => ({
    title: group.title,
    items: group.items.filter(
      (item) => (!item.admin || admin) && (!item.dev || dev),
    ),
  })).filter((group) => group.items.length > 0);
}

export function flatNav(admin: boolean, dev: boolean): NavItem[] {
  return navFor(admin, dev).flatMap((group) => group.items);
}
