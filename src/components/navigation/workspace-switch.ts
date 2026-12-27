import type { AppEnvironmentMode, UserSession } from '../../types/auth.ts';

export function workspaceSwitch(mode: AppEnvironmentMode, session: UserSession | null) {
  const current = session?.activeWorkspace ?? 'SHOOTS';
  if (mode === 'demo') {
    if (current === 'SHOOTS') {
      return { personaId: 'editor-default', toast: 'Switched to Editor Mode (Vikram Das)' };
    }
    return { personaId: 'agent-standard', toast: 'Switched to Agent Mode (Karan Malhotra)' };
  }

  const available = session?.availableWorkspaces;
  if (!available?.includes('SHOOTS') || !available.includes('EDITING')) return null;
  if (current === 'SHOOTS') return { workspace: 'EDITING', toast: 'Switched to Editor Mode' } as const;
  return { workspace: 'SHOOTS', toast: 'Switched to Agent Mode' } as const;
}
