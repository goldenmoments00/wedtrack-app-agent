import { randomUUID } from 'expo-crypto';
import { SecureStorage } from './secure-storage';
import { SessionStore } from './session-store';
import { ApiClient } from './api-client';
import { LiveAuthService } from './live-auth';
import { AgentWorkService } from './agent-work';
import { MyProfileService } from './my-profile';

export const sessionStore = new SessionStore(SecureStorage);
export const apiClient = new ApiClient({ baseUrl: process.env.EXPO_PUBLIC_API_URL, sessionStore });
export const liveAuth = new LiveAuthService(apiClient, sessionStore);
export const agentWork = new AgentWorkService(apiClient);
export const myProfile = new MyProfileService(apiClient, randomUUID);
