// Google sign-in goes through the Fokus auth Worker (../fokus-auth), which
// holds the client secret. The client ID is public and must match the one the
// Worker uses; it comes from Google Cloud Console → Credentials (type "Web
// application", redirect URI https://<extension-id>.chromiumapp.org/).
export const AUTH_BASE = 'https://fokus.bytara.web.id';
export const GOOGLE_CLIENT_ID = '5809913437-dm5emdl4hpi32495o8qqf8fricln4r8c.apps.googleusercontent.com';
