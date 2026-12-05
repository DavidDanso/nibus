import {
  BookOpen,
  Bus,
  CircleDot,
  Film,
  HeartHandshake,
  HeartPulse,
  HelpCircle,
  Home,
  PiggyBank,
  ShoppingBag,
  Tag,
  Users,
  Utensils,
  Wifi,
  type LucideIcon,
} from 'lucide-react';

const ICON_MAP: Record<string, LucideIcon> = {
  Utensils,
  Bus,
  Wifi,
  Home,
  Users,
  HeartHandshake,
  ShoppingBag,
  Film,
  HeartPulse,
  BookOpen,
  PiggyBank,
  CircleDot,
  HelpCircle,
  Tag,
};

interface CategoryIconProps {
  icon: string;
  className?: string;
  color?: string;
}

export function CategoryIcon({ icon, className = 'h-3.5 w-3.5', color }: CategoryIconProps) {
  const Icon = ICON_MAP[icon] ?? Tag;
  return <Icon className={className} style={color ? { color } : undefined} aria-hidden="true" />;
}
