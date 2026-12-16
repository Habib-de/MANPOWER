import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { API_BASE_URL } from './config';

// Matches any old hardcoded address like http://192.168.0.101:8080/api
const OLD_HARDCODED = /^https?:\/\/[^/]+:8080\/api/;

let installed = false;
let unauthorizedHandler: (() => void) | null = null;

// The root layout registers this so a 401 can log the user out in memory too
export const setUnauthorizedHandler = (fn: () => void) => {
  unauthorizedHandler = fn;
};

// Call once at app start
export const installAuthFetch = () => {
  if (installed) return;
  installed = true;

  // ---- axios: add the token and fix old hardcoded addresses ----
  axios.interceptors.request.use(async (config) => {
    let url = config.url ?? '';
    const isApiCall = OLD_HARDCODED.test(url) || url.startsWith(API_BASE_URL);
    if (!isApiCall) return config;

    url = url.replace(OLD_HARDCODED, API_BASE_URL);
    config.url = url;

    if (!url.startsWith(`${API_BASE_URL}/auth/`)) {
      const token = await AsyncStorage.getItem('token');
      if (token) {
        (config.headers as any)['Authorization'] = `Bearer ${token}`;
      }
    }
    return config;
  });

  axios.interceptors.response.use(
    (response) => response,
    async (error) => {
      const url: string = error.config?.url ?? '';
      if (error.response?.status === 401 && !url.includes('/auth/')) {
        await AsyncStorage.multiRemove(['token', 'userId', 'userRole']);
        unauthorizedHandler?.();
      }
      return Promise.reject(error);
    }
  );

  const originalFetch = globalThis.fetch.bind(globalThis);

  globalThis.fetch = async (input: any, init: RequestInit = {}) => {
    let url: string = typeof input === 'string' ? input : input?.url ?? String(input);

    const isApiCall = OLD_HARDCODED.test(url) || url.startsWith(API_BASE_URL);
    if (!isApiCall) {
      return originalFetch(input, init);
    }

    url = url.replace(OLD_HARDCODED, API_BASE_URL);

    const isAuthCall = url.startsWith(`${API_BASE_URL}/auth/`);
    const token = isAuthCall ? null : await AsyncStorage.getItem('token');

    const res = await originalFetch(url, {
      ...init,
      headers: {
        ...((init.headers as Record<string, string>) || {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });

    if (res.status === 401 && !isAuthCall) {
      await AsyncStorage.multiRemove(['token', 'userId', 'userRole']);
      unauthorizedHandler?.(); // the layout then sends the user to the home page
    }
    return res;
  };
};

export const authFetch = (url: string, options: RequestInit = {}) => fetch(url, options);