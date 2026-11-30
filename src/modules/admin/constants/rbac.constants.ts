export type PermissionActionKey =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'approve'
  | 'export'
  | 'assign'
  | 'moderate';

export interface PermissionActionSpec {
  key: PermissionActionKey;
  label: string;
}

export interface RbacModuleSpec {
  moduleId: string;
  moduleName: string;
  description: string;
  iconName: string;
  supportedActions: PermissionActionSpec[];
}

export interface RbacModuleGroup {
  groupName: 'Core' | 'Logistics & Fulfillment' | 'Finance & Governance' | 'System Control';
  modules: RbacModuleSpec[];
}

const A = {
  view: { key: 'view' as const, label: 'View' },
  create: { key: 'create' as const, label: 'Create' },
  edit: { key: 'edit' as const, label: 'Edit' },
  delete: { key: 'delete' as const, label: 'Delete' },
  approve: { key: 'approve' as const, label: 'Approve' },
  export: { key: 'export' as const, label: 'Export' },
  assign: { key: 'assign' as const, label: 'Assign' },
  moderate: { key: 'moderate' as const, label: 'Moderate' },
};

export const RBAC_MODULE_GROUPS: RbacModuleGroup[] = [
  {
    groupName: 'Core',
    modules: [
      {
        moduleId: 'dashboard',
        moduleName: 'Dashboard & Live Metrics',
        description: 'View executive KPIs, order velocity, and attention items.',
        iconName: 'dashboard',
        supportedActions: [A.view],
      },
      {
        moduleId: 'orders',
        moduleName: 'Orders & Fulfillment',
        description: 'Inspect customer orders, update transitions, and export manifests.',
        iconName: 'shopping_bag',
        supportedActions: [A.view, A.edit, A.export],
      },
      {
        moduleId: 'catalog',
        moduleName: 'Products & Inventory',
        description: 'Manage marketplace products, dark store stock, and approvals.',
        iconName: 'inventory_2',
        supportedActions: [A.view, A.create, A.edit, A.delete, A.approve],
      },
      {
        moduleId: 'categories',
        moduleName: 'Categories Hierarchy',
        description: 'Configure 3-level category trees and category imagery.',
        iconName: 'category',
        supportedActions: [A.view, A.create, A.edit, A.delete],
      },
      {
        moduleId: 'marketing',
        moduleName: 'Banners & Layout Studio',
        description: 'Manage Customer App & Driver App campaign banners and offers.',
        iconName: 'campaign',
        supportedActions: [A.view, A.create, A.edit, A.delete],
      },
    ],
  },
  {
    groupName: 'Logistics & Fulfillment',
    modules: [
      {
        moduleId: 'assignments',
        moduleName: 'Driver Assignments',
        description: 'View unallocated runs and manually dispatch riders.',
        iconName: 'assignment_ind',
        supportedActions: [A.view, A.assign],
      },
      {
        moduleId: 'hubs',
        moduleName: 'Dark Store Hubs',
        description: 'Manage dark store pins, service zones, and dispatch SLAs.',
        iconName: 'warehouse',
        supportedActions: [A.view, A.create, A.edit, A.delete],
      },
      {
        moduleId: 'delivery_partners',
        moduleName: 'Delivery Partners & KYC',
        description: 'Review rider KYC documents, suspend/activate accounts, and manage fleet.',
        iconName: 'two_wheeler',
        supportedActions: [A.view, A.edit, A.approve],
      },
    ],
  },
  {
    groupName: 'Finance & Governance',
    modules: [
      {
        moduleId: 'vendors',
        moduleName: 'Vendors & Onboarding',
        description: 'Onboard boutique partners, configure commissions, and manage status.',
        iconName: 'storefront',
        supportedActions: [A.view, A.create, A.edit, A.approve],
      },
      {
        moduleId: 'payments',
        moduleName: 'Payments & Settlements',
        description: 'Track vendor payouts, approve settlements, and export summaries.',
        iconName: 'payments',
        supportedActions: [A.view, A.approve, A.export],
      },
      {
        moduleId: 'ledger',
        moduleName: 'Financial Ledger',
        description: 'Inspect immutable commission and settlement ledger entries.',
        iconName: 'receipt_long',
        supportedActions: [A.view, A.export],
      },
      {
        moduleId: 'reviews',
        moduleName: 'Customer Reviews',
        description: 'Inspect product ratings and moderate flagged reviews.',
        iconName: 'star',
        supportedActions: [A.view, A.moderate],
      },
      {
        moduleId: 'support',
        moduleName: 'Customer & Driver Support',
        description: 'Handle customer and driver tickets, replies, and escalations.',
        iconName: 'support_agent',
        supportedActions: [A.view, A.edit, A.assign],
      },
      {
        moduleId: 'reports',
        moduleName: 'Reports & CSV Exports',
        description: 'Generate sales, vendor, driver, review, and inventory reports.',
        iconName: 'analytics',
        supportedActions: [A.view, A.export],
      },
    ],
  },
  {
    groupName: 'System Control',
    modules: [
      {
        moduleId: 'roles_permissions',
        moduleName: 'Roles & Permissions',
        description: 'Manage admin staff, vendor role bindings, and permission matrices.',
        iconName: 'admin_panel_settings',
        supportedActions: [A.view, A.create, A.edit, A.delete],
      },
      {
        moduleId: 'settings',
        moduleName: 'Settings & Sessions',
        description: 'Manage profile, password rotation, and session security controls.',
        iconName: 'settings',
        supportedActions: [A.view, A.edit],
      },
    ],
  },
];

export const ALL_RBAC_MODULES = RBAC_MODULE_GROUPS.flatMap((g) => g.modules);

export function buildFullPermissions(): Record<string, PermissionActionKey[]> {
  const map: Record<string, PermissionActionKey[]> = {};
  for (const mod of ALL_RBAC_MODULES) {
    map[mod.moduleId] = mod.supportedActions.map((act) => act.key);
  }
  return map;
}

export interface DefaultRoleTemplate {
  name: string;
  slug: string;
  description: string;
  isSystemProtected: boolean;
  permissions: Record<string, PermissionActionKey[]>;
}

export const DEFAULT_RBAC_ROLES: DefaultRoleTemplate[] = [
  {
    name: 'Super Admin',
    slug: 'super-admin',
    description: 'Unrestricted platform governance across all operations, finance, and RBAC modules.',
    isSystemProtected: true,
    permissions: buildFullPermissions(),
  },
  {
    name: 'Central Admin',
    slug: 'central-admin',
    description: 'Full operational oversight for catalog, logistics, support, and vendor governance.',
    isSystemProtected: true,
    permissions: buildFullPermissions(),
  },
  {
    name: 'Marketplace Operations',
    slug: 'role-marketplace-ops',
    description: 'Live order execution, dark store hubs, driver dispatch, and support escalations.',
    isSystemProtected: false,
    permissions: {
      dashboard: ['view'],
      orders: ['view', 'edit', 'export'],
      assignments: ['view', 'assign'],
      hubs: ['view', 'create', 'edit'],
      delivery_partners: ['view', 'edit', 'approve'],
      support: ['view', 'edit', 'assign'],
      reports: ['view', 'export'],
      settings: ['view', 'edit'],
    },
  },
  {
    name: 'Catalog Manager',
    slug: 'catalog-manager',
    description: 'Product inventory, 3-level category trees, and Customer/Driver campaign banners.',
    isSystemProtected: false,
    permissions: {
      dashboard: ['view'],
      catalog: ['view', 'create', 'edit', 'delete', 'approve'],
      categories: ['view', 'create', 'edit', 'delete'],
      marketing: ['view', 'create', 'edit', 'delete'],
      vendors: ['view'],
      reports: ['view'],
      settings: ['view', 'edit'],
    },
  },
  {
    name: 'Finance Reviewer',
    slug: 'finance-reviewer',
    description: 'Vendor payouts, settlement approvals, commission ledgers, and revenue exports.',
    isSystemProtected: false,
    permissions: {
      dashboard: ['view'],
      orders: ['view', 'export'],
      vendors: ['view'],
      payments: ['view', 'approve', 'export'],
      ledger: ['view', 'export'],
      reports: ['view', 'export'],
      settings: ['view', 'edit'],
    },
  },
  {
    name: 'Support Manager',
    slug: 'support-manager',
    description: 'Customer and driver helpdesk ticketing, agent assignment, and review moderation.',
    isSystemProtected: false,
    permissions: {
      dashboard: ['view'],
      orders: ['view'],
      delivery_partners: ['view'],
      reviews: ['view', 'moderate'],
      support: ['view', 'edit', 'assign'],
      settings: ['view', 'edit'],
    },
  },
  {
    name: 'Vendor Boutique Manager',
    slug: 'vendor-boutique-manager',
    description: 'Default role for onboarded boutique vendors managing catalog, orders, and payouts.',
    isSystemProtected: true,
    permissions: {
      dashboard: ['view'],
      orders: ['view', 'edit'],
      catalog: ['view', 'create', 'edit'],
      payments: ['view'],
      support: ['view'],
      settings: ['view', 'edit'],
    },
  },
];
