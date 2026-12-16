import Constants from 'expo-constants';
import { Platform } from 'react-native';

const BACKEND_PORT = 8080;

// Finds the computer running the app, so the IP is never typed by hand
const resolveHost = (): string => {
  // Web: use the same host the browser used to open the app
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return window.location.hostname;
  }
  // Phone or emulator: use the Expo dev server's address
  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) return hostUri.split(':')[0];
  return 'localhost';
};

// In production, set EXPO_PUBLIC_API_URL in a .env file (for example https://api.yourdomain.com/api)
export const API_BASE_URL: string =
  process.env.EXPO_PUBLIC_API_URL ?? `http://${resolveHost()}:${BACKEND_PORT}/api`;

  const ORCHESTRATOR_PORT = 5000;
const CHURN_PORT = 5001;

// In production, set these in .env
export const ORCHESTRATOR_URL: string =
  process.env.EXPO_PUBLIC_ORCHESTRATOR_URL ?? `http://${resolveHost()}:${ORCHESTRATOR_PORT}/api/v1`;

export const CHURN_URL: string =
  process.env.EXPO_PUBLIC_CHURN_URL ?? `http://${resolveHost()}:${CHURN_PORT}`;