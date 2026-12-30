/** Imported before anything that reads the key: the real client then sends to a host of the test */

process.env.EXPO_PUBLIC_POSTHOG_KEY = `phc_${'a'.repeat(40)}`;
process.env.EXPO_PUBLIC_POSTHOG_HOST = 'https://analytics.test';
