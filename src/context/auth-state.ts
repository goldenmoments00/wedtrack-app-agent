import type { AppEnvironmentMode, UserSession } from '../types/auth.ts';
import type { SessionStorage } from '../services/session-store.ts';

export type AuthActivity = 'startup' | 'mode' | 'retry' | 'signIn' | 'chooseStudio' | 'signOut' | null;

export function authProgress(activity: AuthActivity) {
  return { isLoading: activity === 'startup', isPending: activity !== null && activity !== 'startup' };
}

interface RouteState {
  isLoading: boolean;
  isAuthenticated: boolean;
  session: UserSession | null;
  mode: AppEnvironmentMode;
}

export function authRoutes({ isLoading, isAuthenticated, session, mode }: RouteState) {
  if (isLoading) return null;
  const operationsOnly = mode === 'live' && !!session
    && !session.availableWorkspaces.some(workspace => workspace === 'SHOOTS' || workspace === 'EDITING');
  return {
    signIn: !isAuthenticated || mode === 'demo',
    app: isAuthenticated && !operationsOnly,
    operations: isAuthenticated && operationsOnly,
  };
}

async function readDemoPreferences(storage: Pick<SessionStorage, 'getItem'>) {
  try {
    const personaId = await storage.getItem('demo_persona_id');
    const subdomain = await storage.getItem('studio_subdomain');
    return { mode: 'demo', personaId, subdomain } as const;
  } catch {
    return { mode: 'demo', personaId: null, subdomain: null } as const;
  }
}

export async function readAuthPreferences(storage: Pick<SessionStorage, 'getItem'>) {
  // A mode that cannot be read is a start-up failure, never permission to open the demo.
  const storedMode = await storage.getItem('app_mode');
  if (storedMode !== null && storedMode !== 'demo') return { mode: 'live' } as const;
  return readDemoPreferences(storage);
}

/** The way out when the saved mode stays unreadable. Live, because the demo must never open without having been chosen. */
export async function resetToLiveMode(storage: Pick<SessionStorage, 'setItem'>) {
  await storage.setItem('app_mode', 'live');
  return { mode: 'live' } as const;
}

export async function saveDemoPreferences(storage: Pick<SessionStorage, 'setItem'>, preferences: Record<string, string>) {
  for (const [key, value] of Object.entries(preferences)) {
    await storage.setItem(key, value).catch(() => {});
  }
}

export function createStudioSearchGuard() {
  let revision = 0;
  return {
    start: () => ++revision,
    cancel: () => { ++revision; },
    isCurrent: (searchRevision: number) => searchRevision === revision,
  };
}

const CONNECTED_ROUTES = ['index', '(tabs)', '(auth)/sign-in', '(auth)/forgot-password', 'operations-required'];

const AGENT_TABS = ['index', 'orders', 'work', 'schedule'] as const;
const AGENT_SHOOT = 'events/[id]';
export type AgentScreenName = typeof AGENT_TABS[number] | typeof AGENT_SHOOT;

/** The live screen an agent gets in the place of a demo screen, or null when there is none. */
export function agentScreen(session: UserSession | null, navigator: 'root' | 'tabs', name: string): AgentScreenName | null {
  if (session?.activeWorkspace !== 'SHOOTS') return null;
  if (navigator === 'root') return name === AGENT_SHOOT ? name : null;
  return AGENT_TABS.find(tab => tab === name) ?? null;
}

/** What stands in the place of a screen. A screen that is not listed never opens in live mode, because it shows demo data. */
export function liveScreen(auth: RouteState, navigator: 'root' | 'tabs', name: string) {
  if (auth.mode === 'demo') return 'connected';
  if (navigator === 'root' && CONNECTED_ROUTES.includes(name)) return 'connected';
  // The router puts its own redirect inside the screen, where this stand-in would hide it.
  if (!auth.isAuthenticated) return 'signIn';
  if (authRoutes(auth)?.operations) return 'operations';
  if (agentScreen(auth.session, navigator, name)) return 'agent';
  return name === 'profile/index' || (navigator === 'tabs' && name === 'more') ? 'account' : 'unavailable';
}

export function liveAccountValues(session: Partial<UserSession> | null): string[] {
  return [session?.name, session?.email, session?.studio?.name, session?.roles?.join(', ')]
    .filter((value): value is string => typeof value === 'string' && value.length > 0);
}

export function requireDemoMode(mode: AppEnvironmentMode) {
  if (mode !== 'demo') throw new Error('Not available yet');
}
