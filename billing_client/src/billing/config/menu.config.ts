import { routerPathNames } from '../../routes/routerPathNames';

export interface MenuItemConfig {
  id: string;
  name: string;
  url?: string;
  icon: string;
  moduleId?: number;
  submenus?: MenuItemConfig[];
}

/** Main menus: is_group=1. Sub menus use these ids with group_id = parent. */
export const MENU_MODULE = {
  dashboard: 15,
  createInvoice: 13,
  invoiceList: 14,
  customerBalance: 140,
  admin: 7,
  expense: 12,
} as const;

export const MENU_SUB = {
  createUser: 142,
  modulePermission: 143,
  companyDetails: 147,
  expenseType: 152,
  expenseEntry: 153,
  expenseReport: 154,
} as const;

const leafIds = (item: MenuItemConfig): number[] => {
  if (item.submenus && item.submenus.length > 0) {
    return item.submenus.flatMap(leafIds);
  }
  return item.moduleId != null ? [item.moduleId] : [];
};

/** Parent-only grants (old users) unlock every child of that group. */
export const expandModuleIds = (moduleIds: number[] | undefined): Set<number> => {
  const allowed = new Set((moduleIds || []).map(Number));
  if (allowed.has(MENU_MODULE.createInvoice)) allowed.add(MENU_MODULE.invoiceList);
  if (allowed.has(10)) allowed.add(MENU_MODULE.customerBalance);
  if (allowed.has(4)) {
    allowed.add(MENU_SUB.createUser);
    allowed.add(MENU_SUB.modulePermission);
  }
  for (const group of billingMenuConfig) {
    const children = leafIds(group);
    if (children.length === 0) continue;
    const hasChild = children.some((id) => allowed.has(id));
    if (group.moduleId != null && allowed.has(group.moduleId) && !hasChild) {
      children.forEach((id) => allowed.add(id));
    }
    if (hasChild && group.moduleId != null) {
      allowed.add(group.moduleId);
    }
  }
  return allowed;
};

export const filterMenuByModules = (items: MenuItemConfig[], moduleIds: number[]): MenuItemConfig[] => {
  const allowed = expandModuleIds(moduleIds);
  const filter = (list: MenuItemConfig[]): MenuItemConfig[] =>
    list
      .map((item) => {
        if (item.submenus && item.submenus.length > 0) {
          const submenus = filter(item.submenus);
          if (submenus.length === 0) return null;
          return { ...item, submenus };
        }
        if (item.moduleId == null || allowed.has(item.moduleId)) return item;
        return null;
      })
      .filter((item): item is MenuItemConfig => item != null);
  return filter(items);
};

export const hasModuleAccess = (moduleIds: number[] | undefined, moduleId: number): boolean =>
  expandModuleIds(moduleIds).has(moduleId);

export const defaultAppPath = (moduleIds: number[] | undefined): string =>
  hasModuleAccess(moduleIds, MENU_MODULE.dashboard)
    ? routerPathNames.dashboard
    : hasModuleAccess(moduleIds, MENU_MODULE.createInvoice)
    ? routerPathNames.createInvoice
    : hasModuleAccess(moduleIds, MENU_MODULE.invoiceList)
    ? routerPathNames.invoiceList
    : hasModuleAccess(moduleIds, MENU_MODULE.customerBalance)
    ? routerPathNames.credit.customerBalance
    : routerPathNames.expense.entry;

const pathMatches = (pathname: string, url?: string) =>
  !!url && (pathname === url || pathname.startsWith(`${url}/`));

export const moduleIdForPath = (pathname: string): number | null => {
  if (pathname.includes('/app/users/change-password')) return null;
  let bestUrl = '';
  let bestId: number | null = null;
  const walk = (list: MenuItemConfig[]) => {
    for (const item of list) {
      const url = item.url || '';
      if (pathMatches(pathname, url) && url.length >= bestUrl.length) {
        bestUrl = url;
        bestId = item.moduleId ?? null;
      }
      if (item.submenus) walk(item.submenus);
    }
  };
  walk(billingMenuConfig);
  return bestId;
};

export const billingMenuConfig: MenuItemConfig[] = [
  {
    id: 'dashboard',
    name: 'Dashboard',
    icon: 'fas fa-chart-pie',
    moduleId: MENU_MODULE.dashboard,
    url: routerPathNames.dashboard,
  },
  {
    id: 'create-invoice',
    name: 'Create Invoice',
    icon: 'fas fa-file-invoice-dollar',
    moduleId: MENU_MODULE.createInvoice,
    url: routerPathNames.createInvoice,
  },
  {
    id: 'invoice-list',
    name: 'Invoice List',
    icon: 'fas fa-list',
    moduleId: MENU_MODULE.invoiceList,
    url: routerPathNames.invoiceList,
  },
  {
    id: 'customer-balance',
    name: 'Customer Balance',
    icon: 'fas fa-wallet',
    moduleId: MENU_MODULE.customerBalance,
    url: routerPathNames.credit.customerBalance,
  },
  {
    id: 'admin',
    name: 'Admin',
    icon: 'fas fa-user-shield',
    moduleId: MENU_MODULE.admin,
    submenus: [
      { id: 'company-details', name: 'Company Details', url: routerPathNames.admin.companyDetails, icon: 'fas fa-building', moduleId: MENU_SUB.companyDetails },
      { id: 'create-user', name: 'Create User', url: routerPathNames.users.create, icon: 'fas fa-user-plus', moduleId: MENU_SUB.createUser },
      { id: 'permission', name: 'Module Permission', url: routerPathNames.users.permission, icon: 'fas fa-key', moduleId: MENU_SUB.modulePermission },
    ],
  },
  {
    id: 'expense',
    name: 'Expense',
    icon: 'fas fa-money-bill-wave',
    moduleId: MENU_MODULE.expense,
    submenus: [
      { id: 'expense-type', name: 'Expense Type', url: routerPathNames.expense.type, icon: 'fas fa-tags', moduleId: MENU_SUB.expenseType },
      { id: 'expense-entry', name: 'Expense Entry', url: routerPathNames.expense.entry, icon: 'fas fa-receipt', moduleId: MENU_SUB.expenseEntry },
      { id: 'expense-report', name: 'Expense Report', url: routerPathNames.expense.report, icon: 'fas fa-chart-line', moduleId: MENU_SUB.expenseReport },
    ],
  },
];
