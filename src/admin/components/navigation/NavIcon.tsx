import React from 'react';
import {
  BarChart3,
  CreditCard,
  FileSearch,
  FileText,
  Gift,
  Headphones,
  KeyRound,
  Layers,
  LayoutGrid,
  MessageSquare,
  Package,
  ReceiptText,
  ScrollText,
  Settings,
  Shield,
  ShoppingCart,
  Store,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';

export const NavIcon: React.FC<{ name: string; className?: string }> = ({
  name,
  className = 'h-4 w-4',
}) => {
  const props = { className, 'aria-hidden': true as const };
  switch (name) {
    case 'activity': return <LayoutGrid {...props} />;
    case 'chart': return <BarChart3 {...props} />;
    case 'users': return <Users {...props} />;
    case 'badge': return <UserCheck {...props} />;
    case 'package': return <Package {...props} />;
    case 'team': return <Users {...props} />;
    case 'card': return <CreditCard {...props} />;
    case 'cart': return <ShoppingCart {...props} />;
    case 'receipt': return <ReceiptText {...props} />;
    case 'gift': return <Gift {...props} />;
    case 'store': return <Store {...props} />;
    case 'wallet': return <Wallet {...props} />;
    case 'headphones': return <Headphones {...props} />;
    case 'layers': return <Layers {...props} />;
    case 'message': return <MessageSquare {...props} />;
    case 'file': return <FileText {...props} />;
    case 'settings': return <Settings {...props} />;
    case 'shield': return <Shield {...props} />;
    case 'scroll': return <ScrollText {...props} />;
    case 'file-search': return <FileSearch {...props} />;
    case 'key': return <KeyRound {...props} />;
    case 'growth': return <BarChart3 {...props} />;
    default: return <Layers {...props} />;
  }
};
