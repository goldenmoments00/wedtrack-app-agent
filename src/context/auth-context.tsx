import React, { createContext, useCallback, useContext, useState, useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import type { UserSession, AppEnvironmentMode, WorkspaceMode, StudioBranding } from '@/types/auth';
import { resolveEffectivePermissions } from '@/types/permissions';
import type { RolePermissions } from '@/types/permissions';
import { DEMO_PERSONAS } from '@/fixtures/personas';
import type { DemoPersona } from '@/fixtures/personas';
import { DEMO_STUDIOS } from '@/fixtures/studios';
import { SecureStorage } from '@/services/secure-storage';
import { apiClient, liveAuth } from '@/services/live-auth-runtime';
import { authProgress, readAuthPreferences, resetToLiveMode, saveDemoPreferences, createStudioSearchGuard, requireDemoMode } from './auth-state';
import type { AuthActivity } from './auth-state';
import { restoreFailure } from '@/services/auth-errors';
import type { AuthIssue } from '@/services/auth-errors';
import { ApiError } from '@/services/api-client';
import { EMPTY_PERMISSIONS } from '@/services/session-mapping';
import type { LiveAuthResult, StudioChoice } from '@/services/live-auth';

interface AuthContextType {
  isAuthenticated: boolean;
  isLoading: boolean;
  isPending: boolean;
  mode: AppEnvironmentMode;
  session: UserSession | null;
  permissions: RolePermissions;
  currentPersona: DemoPersona | null;
  selectedStudio: StudioBranding | null;
  isExpired: boolean;
  isDeactivated: boolean;
  authError: AuthIssue | null;
  restoreIssue: AuthIssue | null;
  startupError: string | null;
  retryStartup: () => Promise<void>;
  startInLiveMode: () => Promise<void>;
  cancelStudioSearch: () => void;
  isLiveConfigured: boolean;
  studioChoices: StudioChoice[] | null;
  findStudio: (subdomainOrName: string) => Promise<StudioBranding | null>;
  selectStudio: (studio: StudioBranding | null) => Promise<void>;
  chooseLiveStudio: (membershipId: string) => Promise<boolean>;
  signIn: (email: string, password?: string, onAuthenticated?: () => void) => Promise<boolean>;
  signOut: () => Promise<void>;
  switchWorkspace: (workspace: WorkspaceMode) => void;
  switchDemoPersona: (personaId: string) => Promise<void>;
  setMode: (mode: AppEnvironmentMode) => Promise<void>;
  refreshSession: () => Promise<void>;
  /** The studio's current name for the signed-in person, shown everywhere without signing in again. */
  showSavedName: (person: Pick<UserSession, 'email' | 'name'>) => void;
  updateProfile: (name: string, phone?: string, avatarUrl?: string) => Promise<void>;
  updateAvatar: (avatarUrl: string) => Promise<void>;
  updateStudioUpi: (upiId: string, upiName: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [activity, setActivity] = useState<AuthActivity>('startup');
  const [mode, setModeState] = useState<AppEnvironmentMode>('live');
  const modeRef = useRef<AppEnvironmentMode>('live');
  const transition = useRef(0);
  const operation = useRef(false);
  const studioSearch = useRef(createStudioSearchGuard()).current;
  const [currentPersona, setCurrentPersona] = useState<DemoPersona | null>(null);
  const [session, setSession] = useState<UserSession | null>(null);
  const [permissions, setPermissions] = useState<RolePermissions>(EMPTY_PERMISSIONS);
  const [selectedStudio, setSelectedStudio] = useState<StudioBranding | null>(null);
  const [isExpired, setIsExpired] = useState(false);
  const [isDeactivated, setIsDeactivated] = useState(false);
  const [authError, setAuthError] = useState<AuthIssue | null>(null);
  const [restoreIssue, setRestoreIssue] = useState<AuthIssue | null>(null);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [studioChoices, setStudioChoices] = useState<StudioChoice[] | null>(null);

  const applyLiveResult = (result: LiveAuthResult | null) => {
    if (result && 'restoreIssue' in result) {
      applyLiveResult(null);
      if (result.restoreIssue.source === 'restore') setRestoreIssue(result.restoreIssue);
      else setAuthError(result.restoreIssue);
      return;
    }
    setCurrentPersona(null);
    setIsExpired(false);
    if (!result || 'needsStudio' in result) {
      setSession(null);
      setPermissions(EMPTY_PERMISSIONS);
      setSelectedStudio(null);
      setStudioChoices(result && 'needsStudio' in result ? result.studios : null);
      return;
    }
    setSession(result.session);
    setPermissions(result.permissions);
    setSelectedStudio(result.session.studio);
    setStudioChoices(null);
  };

  const restoreLiveSession = async (revision: number) => {
    try {
      const result = await liveAuth.restore();
      if (revision === transition.current) {
        applyLiveResult(result);
        setRestoreIssue(null);
        setAuthError(null);
      }
    } catch (error) {
      if (revision === transition.current) {
        const issue = restoreFailure(error);
        if (issue.source === 'restore') setRestoreIssue(issue);
        else {
          setRestoreIssue(null);
          setAuthError(issue);
        }
      }
    }
  };

  const startUp = async (loadPreferences: () => ReturnType<typeof readAuthPreferences>, failureMessage: string) => {
    if (operation.current) return;
    operation.current = true;
    const revision = ++transition.current;
    setActivity('startup');
    setStartupError(null);
    try {
      const preferences = await loadPreferences();
      if (revision !== transition.current) return;
      modeRef.current = preferences.mode;
      setModeState(preferences.mode);
      if (preferences.mode === 'live') {
        await restoreLiveSession(revision);
      } else {
        const persona = DEMO_PERSONAS.find(persona => persona.id === preferences.personaId) ?? DEMO_PERSONAS[0];
        setCurrentPersona(persona);
        setSession(persona.session);
        setPermissions(resolveEffectivePermissions(persona.permissions));
        setSelectedStudio(DEMO_STUDIOS[preferences.subdomain ?? ''] ?? DEMO_STUDIOS.goldenmoment);
      }
    } catch {
      if (revision === transition.current) {
        applyLiveResult(null);
        setStartupError(failureMessage);
      }
    } finally {
      if (revision === transition.current) {
        operation.current = false;
        setActivity(null);
      }
    }
  };

  const retryStartup = () => startUp(() => readAuthPreferences(SecureStorage),
    'Could not read the saved app mode. Unlock your device, then retry.');
  const startInLiveMode = () => startUp(() => resetToLiveMode(SecureStorage),
    'Could not save the app mode. Unlock your device and try again. If this keeps happening, reinstall the app.');

  useEffect(() => {
    let active = true;
    apiClient.setOnSessionEnded(() => {
      if (!active || modeRef.current !== 'live') return;
      ++transition.current;
      operation.current = false;
      studioSearch.cancel();
      applyLiveResult(null);
      setRestoreIssue(null);
      setIsExpired(true);
      setAuthError({ source: 'other', message: 'This session has ended. Sign in again.' });
      setActivity(null);
    });
    void retryStartup();
    return () => {
      active = false;
      ++transition.current;
      operation.current = false;
      studioSearch.cancel();
    };
  }, []);

  const setMode = async (newMode: AppEnvironmentMode) => {
    studioSearch.cancel();
    if (operation.current || newMode === modeRef.current) return;
    operation.current = true;
    const revision = ++transition.current;
    setActivity('mode');
    try {
      // Saved before it is shown: a failed write leaves the old mode as it was, and live sign-in always finds "live" saved.
      await SecureStorage.setItem('app_mode', newMode);
      if (revision !== transition.current) return;
      modeRef.current = newMode;
      setModeState(newMode);
      applyLiveResult(null);
      setIsDeactivated(false);
      setAuthError(null);
      setRestoreIssue(null);
      if (newMode === 'live') {
        await restoreLiveSession(revision);
      } else {
        const personaId = await SecureStorage.getItem('demo_persona_id').catch(() => null);
        if (revision !== transition.current) return;
        const persona = DEMO_PERSONAS.find(persona => persona.id === personaId) ?? DEMO_PERSONAS[0];
        setCurrentPersona(persona);
        setSession(persona.session);
        setPermissions(resolveEffectivePermissions(persona.permissions));
        setSelectedStudio(persona.session.studio);
      }
    } catch {
      if (revision === transition.current) setAuthError({ source: 'other', message: 'Could not change mode. Please retry.' });
    } finally {
      if (revision === transition.current) {
        operation.current = false;
        setActivity(null);
      }
    }
  };

  const findStudio = async (query: string): Promise<StudioBranding | null> => {
    const revision = studioSearch.start();
    const clean = query.trim().toLowerCase();
    if (modeRef.current === 'live') {
      try {
        const studio = await apiClient.get<StudioBranding>(`/v1/studios/${encodeURIComponent(clean)}`, { authenticated: false });
        if (typeof studio.name !== 'string' || typeof studio.subdomain !== 'string') throw new Error('Invalid studio response.');
        const branding: StudioBranding = { name: studio.name, subdomain: studio.subdomain,
          ...(typeof studio.logoUrl === 'string' ? { logoUrl: studio.logoUrl } : {}),
          ...(typeof studio.primaryColor === 'string' ? { primaryColor: studio.primaryColor } : {}) };
        if (!studioSearch.isCurrent(revision)) return null;
        setSelectedStudio(branding);
        return branding;
      } catch (error) {
        if (!studioSearch.isCurrent(revision)) return null;
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    }
    const match = Object.values(DEMO_STUDIOS).find(
      studio => studio.subdomain.toLowerCase() === clean || studio.name.toLowerCase().includes(clean)
    );
    if (match) {
      setSelectedStudio(match);
      await saveDemoPreferences(SecureStorage, { studio_subdomain: match.subdomain });
      return match;
    }
    return null;
  };

  const selectStudio = async (studio: StudioBranding | null) => {
    studioSearch.cancel();
    setSelectedStudio(studio);
    if (mode === 'demo' && studio) await saveDemoPreferences(SecureStorage, { studio_subdomain: studio.subdomain });
  };

  const switchDemoPersona = async (personaId: string) => {
    if (modeRef.current !== 'demo') return;
    studioSearch.cancel();
    const found = DEMO_PERSONAS.find(persona => persona.id === personaId);
    if (!found) return;
    setCurrentPersona(found);
    setSession(found.session);
    setPermissions(resolveEffectivePermissions(found.permissions));
    setSelectedStudio(found.session.studio);
    setIsExpired(false);
    setIsDeactivated(!found.session.isActive);
    await saveDemoPreferences(SecureStorage, { demo_persona_id: personaId, studio_subdomain: found.session.studio.subdomain });
  };

  const switchWorkspace = async (newWorkspace: WorkspaceMode) => {
    if (!session) return;
    if (mode === 'demo') {
      if (!session.availableWorkspaces.includes(newWorkspace)) {
        const personas = { SHOOTS: 'agent-standard', EDITING: 'editor-default', OPERATIONS: 'owner-admin' };
        await switchDemoPersona(personas[newWorkspace]);
        return;
      }
    } else if (newWorkspace === 'OPERATIONS' || !session.availableWorkspaces.includes(newWorkspace)) {
      return;
    }
    setSession({ ...session, activeWorkspace: newWorkspace });
  };

  const signIn = async (email: string, password?: string, onAuthenticated?: () => void): Promise<boolean> => {
    if (mode === 'demo') {
      const persona = DEMO_PERSONAS.find(persona => persona.session.email.toLowerCase() === email.toLowerCase()) ?? DEMO_PERSONAS[0];
      await switchDemoPersona(persona.id);
      return true;
    }
    if (!apiClient.getBaseUrl()) throw new ApiError({ code: 'LIVE_NOT_CONFIGURED', status: 0, message: 'Live mode is not configured' });
    if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
      throw new Error('Live sign-in is available in the iOS and Android app. Use the website on this device.');
    }
    const appVersion = Constants.expoConfig?.version;
    if (!appVersion) throw new Error('The app version is unavailable. Please reinstall the app.');
    studioSearch.cancel();
    if (operation.current) return false;
    operation.current = true;
    const revision = ++transition.current;
    setActivity('signIn');
    setAuthError(null);
    try {
      const result = await liveAuth.signIn({
        email: email.trim(), password: password ?? '',
        ...(selectedStudio ? { studio: selectedStudio.subdomain } : {}),
        device: { platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID', appVersion },
      }, () => {
        onAuthenticated?.();
        if (revision === transition.current) setRestoreIssue(null);
      });
      if (revision !== transition.current || modeRef.current !== 'live') return false;
      applyLiveResult(result);
      return !('needsStudio' in result) && !('restoreIssue' in result);
    } finally {
      if (revision === transition.current) {
        operation.current = false;
        setActivity(null);
      }
    }
  };

  const chooseLiveStudio = async (membershipId: string): Promise<boolean> => {
    studioSearch.cancel();
    if (modeRef.current !== 'live' || operation.current) return false;
    operation.current = true;
    const revision = ++transition.current;
    setActivity('chooseStudio');
    try {
      const result = await liveAuth.chooseStudio(membershipId);
      if (revision !== transition.current || modeRef.current !== 'live') return false;
      setRestoreIssue(null);
      setAuthError(null);
      applyLiveResult(result);
      return !('restoreIssue' in result);
    } finally {
      if (revision === transition.current) {
        operation.current = false;
        setActivity(null);
      }
    }
  };

  const signOut = async () => {
    studioSearch.cancel();
    if (operation.current) return;
    operation.current = true;
    const revision = ++transition.current;
    setActivity('signOut');
    setAuthError(null);
    let cleared = true;
    if (modeRef.current === 'live') {
      // Callers navigate when this resolves. Never navigate again after the old server logout.
      try {
        await new Promise<void>((resolve, reject) => {
          void liveAuth.signOut(resolve).catch(reject);
        });
      } catch {
        cleared = false;
        if (revision !== transition.current) return;
        setAuthError({ source: 'other', message: 'Secure storage could not be cleared. Unlock your device and retry sign-out.' });
      }
    }
    if (revision !== transition.current) return;
    operation.current = false;
    if (cleared) setRestoreIssue(null);
    if (modeRef.current === 'live') setCurrentPersona(null);
    setSession(null);
    setPermissions(EMPTY_PERMISSIONS);
    setSelectedStudio(null);
    setStudioChoices(null);
    setIsExpired(false);
    setIsDeactivated(false);
    setActivity(null);
  };

  const refreshSession = async () => {
    if (modeRef.current === 'demo') {
      setIsExpired(false);
      return;
    }
    if (operation.current) return;
    operation.current = true;
    studioSearch.cancel();
    const revision = ++transition.current;
    setActivity('retry');
    await restoreLiveSession(revision);
    if (revision === transition.current) {
      operation.current = false;
      setActivity(null);
    }
  };

  const showSavedName = useCallback(({ email, name }: Pick<UserSession, 'email' | 'name'>) => {
    // The email is compared because the answer may arrive after someone else has signed in.
    setSession(known => (known && known.email === email && known.name !== name ? { ...known, name } : known));
  }, []);

  const updateProfile = async (name: string, phone?: string, avatarUrl?: string) => {
    requireDemoMode(modeRef.current);
    if (session) {
      const updated = {
        ...session,
        name,
        phone,
        ...(avatarUrl !== undefined ? { avatarUrl } : {}),
      };
      setSession(updated);
      if (avatarUrl) {
        await SecureStorage.setItem(`user_avatar_${session.id}`, avatarUrl).catch(() => {});
      }
    }
  };

  const updateAvatar = async (avatarUrl: string) => {
    requireDemoMode(modeRef.current);
    if (session) {
      setSession({
        ...session,
        avatarUrl,
      });
      await SecureStorage.setItem(`user_avatar_${session.id}`, avatarUrl).catch(() => {});
    }
  };

  const updateStudioUpi = async (adminUpiId: string, adminUpiName: string) => {
    requireDemoMode(modeRef.current);
    if (selectedStudio) {
      const updated = { ...selectedStudio, adminUpiId, adminUpiName };
      setSelectedStudio(updated);
      if (session) {
        setSession({ ...session, studio: updated });
      }
    }
  };

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated: !!session && !isExpired && !isDeactivated,
        ...authProgress(activity),
        mode,
        session,
        permissions,
        currentPersona,
        selectedStudio,
        isExpired,
        isDeactivated,
        authError,
        restoreIssue,
        startupError,
        retryStartup,
        startInLiveMode,
        cancelStudioSearch: studioSearch.cancel,
        isLiveConfigured: !!apiClient.getBaseUrl(),
        studioChoices,

        findStudio,
        selectStudio,
        chooseLiveStudio,
        signIn,
        signOut,
        switchWorkspace,
        switchDemoPersona,
        setMode,
        refreshSession,
        showSavedName,
        updateProfile,
        updateAvatar,
        updateStudioUpi,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
