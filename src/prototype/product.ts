export type ProductBoot = {
  apiBase: (origin: string) => string;
  writeSession: (write: (key: string, value: string) => void) => void;
  shellFixtures: Record<string, unknown>;
  patchWeb?: () => void;
};

const ACCESS_TOKEN_KEY = 'versemate_access_token';

const SIGNED_IN = {
  id: 'user-prototype',
  email: 'jordan.reyes@example.com',
  firstName: 'Jordan',
  lastName: 'Reyes',
  is_admin: false,
  preferred_language: 'en',
  imageSrc: null,
  hasPassword: true,
  pendingEmail: null,
};

export const product: ProductBoot = {
  apiBase: () =>
    (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '') || 'http://localhost:4000',
  patchWeb: () => {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
  },
  writeSession: (write) => {
    write(ACCESS_TOKEN_KEY, 'prototype-session');
  },
  shellFixtures: {
    'GET /auth/session': SIGNED_IN,
    'GET /user/badge-activity': { chapters_read: [], chapters_heard: [], words_looked_up: [] },
  },
};
