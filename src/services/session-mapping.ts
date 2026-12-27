import type { UserSession, UserRole, WorkspaceMode, Profession } from '../types/auth.ts';
import type { DestinationPermission, RolePermissions, PermissionLevel } from '../types/permissions.ts';

export const EMPTY_PERMISSIONS: RolePermissions = {
  destinations: [],
  money: { revenue: 'none', cost: 'none', margin: 'none' },
  orderSections: { client: 'none', crew: 'none', editing: 'none', payments: 'none' },
};

const DESTINATIONS: Record<string, DestinationPermission> = {
  dashboard: 'Dashboard', orders: 'Orders', teams: 'Teams', assignments: 'Assignments',
  payroll: 'Payroll', work: 'Work', packages: 'Packages', payments: 'Payments',
  activity: 'Activity', settings: 'Settings',
};
const ROLES: UserRole[] = ['OWNER', 'ADMIN', 'MANAGER', 'EDITOR', 'AGENT'];
const WORKSPACES: WorkspaceMode[] = ['OPERATIONS', 'EDITING', 'SHOOTS'];
const PROFESSIONS: Profession[] = ['PHOTOGRAPHER', 'VIDEOGRAPHER', 'BOTH'];
const LEVELS: PermissionLevel[] = ['none', 'view', 'edit'];

// Plain strings where the backend may add values later. knownValues, knownPages and knownLevel narrow them.
interface MeResponse {
  user: {
    id: string; name: string; email: string; phone: string | null; avatarUrl: string | null;
    roles: string[]; adminId: string | null; agentId: string | null;
    agentProfession: string | null; editorCategories: string[];
    capabilityStatus: { shootingActive: boolean; editingActive: boolean };
  };
  studio: {
    name: string; subdomain: string; logoUrl: string | null; primaryColor: string | null;
    currency: 'INR'; proEnabled: boolean;
  };
  portals: string[];
  workspaces: string[];
  permissions: {
    pages: string[];
    money: { revenue: string; cost: string; margin: string };
    order: { client: string; crew: string; editing: string; payments: string };
  };
  session: { id: string; platform: string };
}

export interface MappedSession {
  session: UserSession;
  permissions: RolePermissions;
}

/** Installed versions meet newer backends: a value this version does not know grants nothing, but must not refuse the sign-in. */
function knownValues<Known extends string>(values: string[], known: Known[]): Known[] {
  return values.filter((value): value is Known => known.some(knownValue => knownValue === value));
}

function knownPages(pages: string[]): DestinationPermission[] {
  return pages.filter(page => Object.hasOwn(DESTINATIONS, page)).map(page => DESTINATIONS[page]);
}

function knownLevel(level: string): PermissionLevel {
  return LEVELS.find(knownLevelName => knownLevelName === level) ?? 'none';
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string');
}

export function mapMeToSession(value: unknown): MappedSession {
  const me = value as MeResponse;
  let valid = false;
  try {
    valid = [me.user.id, me.user.name, me.user.email, me.studio.name, me.studio.subdomain, me.session.id, me.session.platform]
      .every(field => typeof field === 'string')
      && [me.user.phone, me.user.avatarUrl, me.user.adminId, me.user.agentId, me.user.agentProfession, me.studio.logoUrl, me.studio.primaryColor]
        .every(field => field === null || typeof field === 'string')
      && [me.user.roles, me.user.editorCategories, me.workspaces, me.portals, me.permissions.pages].every(isStringArray)
      && typeof me.user.capabilityStatus.shootingActive === 'boolean' && typeof me.user.capabilityStatus.editingActive === 'boolean'
      && me.studio.currency === 'INR' && typeof me.studio.proEnabled === 'boolean'
      && [me.permissions.money.revenue, me.permissions.money.cost, me.permissions.money.margin].every(level => typeof level === 'string')
      && [me.permissions.order.client, me.permissions.order.crew, me.permissions.order.editing, me.permissions.order.payments]
        .every(level => typeof level === 'string');
  } catch {}
  const roles = valid ? knownValues(me.user.roles, ROLES) : [];
  const workspaces = valid ? knownValues(me.workspaces, WORKSPACES) : [];
  if (roles.length === 0 || workspaces.length === 0) throw new Error('Could not read your account. Try again.');

  const activeWorkspace = workspaces.find(workspace => workspace !== 'OPERATIONS') ?? workspaces[0];
  const agentProfession = PROFESSIONS.find(profession => profession === me.user.agentProfession);
  return {
    session: {
      id: me.user.id,
      canonicalId: me.user.id,
      ...(me.user.agentId !== null ? { legacyAgentId: me.user.agentId } : {}),
      name: me.user.name,
      email: me.user.email,
      ...(me.user.phone !== null ? { phone: me.user.phone } : {}),
      ...(me.user.avatarUrl !== null ? { avatarUrl: me.user.avatarUrl } : {}),
      roles,
      primaryRole: roles[0],
      activeWorkspace,
      availableWorkspaces: workspaces,
      studio: {
        name: me.studio.name,
        subdomain: me.studio.subdomain,
        ...(me.studio.logoUrl !== null ? { logoUrl: me.studio.logoUrl } : {}),
        ...(me.studio.primaryColor !== null ? { primaryColor: me.studio.primaryColor } : {}),
        currency: me.studio.currency,
        currencySymbol: '₹',
        proEnabled: me.studio.proEnabled,
      },
      isOwner: roles.includes('OWNER'),
      ...(agentProfession ? { agentProfession } : {}),
      editorCategories: [...me.user.editorCategories],
      hasDualCapability: workspaces.includes('SHOOTS') && workspaces.includes('EDITING'),
      capabilityStatus: { ...me.user.capabilityStatus },
      isActive: true,
    },
    permissions: {
      destinations: knownPages(me.permissions.pages),
      money: {
        revenue: knownLevel(me.permissions.money.revenue),
        cost: knownLevel(me.permissions.money.cost),
        margin: knownLevel(me.permissions.money.margin),
      },
      orderSections: {
        client: knownLevel(me.permissions.order.client),
        crew: knownLevel(me.permissions.order.crew),
        editing: knownLevel(me.permissions.order.editing),
        payments: knownLevel(me.permissions.order.payments),
      },
    },
  };
}
