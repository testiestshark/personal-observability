import { Plug, Scale, Settings as SettingsIcon, Sun, type LucideIcon } from "lucide-react";

export type NavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  exact: boolean;
};

export const navItems: NavItem[] = [
  { to: "/me", label: "Today", icon: Sun, exact: true },
  { to: "/me/weight", label: "Weight", icon: Scale, exact: false },
  { to: "/me/integrations", label: "Sources", icon: Plug, exact: false },
  { to: "/me/settings", label: "Settings", icon: SettingsIcon, exact: false },
];
