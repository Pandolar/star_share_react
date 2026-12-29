// Layout patterns
export { PageHeader, type PageHeaderProps } from './layout/PageHeader';
export { FilterBar } from './layout/FilterBar';
export { MetricStrip, type MetricItem } from './layout/MetricStrip';
export { InfoGrid, type InfoItem } from './layout/InfoGrid';

// Data patterns
export { DataTable, type AdminColumnMeta, type DataTableProps } from './data/DataTable';
export {
  RowActions,
  type RowActionsProps,
  type RowMenuAction,
  type RowPrimaryAction,
} from './data/RowActions';
export { UserIdentityCell, type UserIdentityCellProps } from './data/UserIdentityCell';
export {
  PackageIdentityCell,
  type PackageIdentityCellProps,
} from './data/PackageIdentityCell';
export { ExactSearchPopover, type ExactSearchField } from './data/ExactSearchPopover';
export {
  HighlightText,
  useTableHighlight,
  buildHighlightRegex,
  highlightReactNode,
  type HighlightTextProps,
} from './data/HighlightText';

// Form patterns
export { FormField } from './form/FormField';

// Feedback patterns
export { LoadingState, EmptyState, ErrorState } from './feedback/States';
export {
  PageSkeleton,
  CardsSkeleton,
  DetailListSkeleton,
  ChartSkeleton,
  ChatListSkeleton,
  ChatMessagesSkeleton,
  InspectorOrdersSkeleton,
} from './feedback/Skeletons';

// Navigation patterns
export { BrandLogo, type BrandLogoProps } from './navigation/BrandLogo';
export {
  SegmentedControl,
  type SegmentedControlProps,
  type SegmentedItem,
} from './navigation/SegmentedControl';
export { NavIcon } from './navigation/NavIcon';
export { SidebarProvider, useSidebar, type ViewportTier } from './navigation/SidebarContext';
export { AdminSidebar } from './navigation/AdminSidebar';
export { MobileNavDrawer } from './navigation/MobileNavDrawer';
export { AdminTopbar } from './navigation/AdminTopbar';
export { CommandPalette } from './navigation/CommandPalette';
export {
  NotificationCenter,
  type AdminAlertItem,
  type AdminTaskItem,
} from './navigation/NotificationCenter';
export { AccountMenu } from './navigation/AccountMenu';
