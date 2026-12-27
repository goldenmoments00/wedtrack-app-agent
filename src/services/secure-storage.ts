import * as SecureStore from 'expo-secure-store';

const STORAGE_PREFIX = 'wedtrack_staff_';

export const SecureStorage = {
  async setItem(key: string, value: string): Promise<void> {
    try {
      await SecureStore.setItemAsync(`${STORAGE_PREFIX}${key}`, value);
    } catch {
      throw new Error('Could not save secure storage. Unlock your device and try again.');
    }
  },

  async getItem(key: string): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(`${STORAGE_PREFIX}${key}`);
    } catch {
      throw new Error('Could not read secure storage. Unlock your device and try again.');
    }
  },

  async removeItem(key: string): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(`${STORAGE_PREFIX}${key}`);
    } catch {
      throw new Error('Could not clear secure storage. Unlock your device and try again.');
    }
  },
};
