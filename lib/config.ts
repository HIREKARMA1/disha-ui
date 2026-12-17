/**
 * Application configuration loaded from environment variables
 */
export const config = {
  // API Configuration
  api: {
    baseUrl: process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000',
    version: process.env.NEXT_PUBLIC_API_VERSION || 'v1',
    fullUrl: `${process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000'}/api/${process.env.NEXT_PUBLIC_API_VERSION || 'v1'}`,
  },

  // App Configuration
  // Prefer NEXT_PUBLIC_APP_URL; APP_URL / VERCEL_URL also work via next.config.js mapping.
  app: {
    name: process.env.NEXT_PUBLIC_APP_NAME || 'HireKarma',
    url: process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3001',
  },

  /**
   * Shortlisted student app — used after Shortlisted-assigned exams (`sl_exam`) finish
   * so candidates return to Shortlisted instead of the Disha student dashboard.
   */
  shortlisted: {
    frontendUrl:
      process.env.NEXT_PUBLIC_SHORTLISTED_FRONTEND_URL ||
      'http://localhost:3003',
  },

  // Feature Flags
  features: {
    analytics: process.env.NEXT_PUBLIC_ENABLE_ANALYTICS === 'true',
    debugMode: process.env.NEXT_PUBLIC_ENABLE_DEBUG_MODE === 'true',
    /**
     * Sun/moon toggle — localhost only, when THEME=dark.
     * Production builds are always light (NODE_ENV=production).
     * Server-only env (not NEXT_PUBLIC_); read from layout, not the browser bundle.
     */
    darkModeToggle:
      process.env.NODE_ENV !== 'production' &&
      process.env.THEME === 'dark',
  },

  // WhatsApp Support Widget
  // Prefer env; fall back to public HireKarma support number (same as footer).
  whatsapp: {
    number:
      process.env.WHATSAPP_NUMBER ||
      process.env.NEXT_PUBLIC_SUPPORT_PHONE ||
      '15554503532',
    message: process.env.WHATSAPP_MESSAGE || 'Hi',
  },

  /** Public support phone (display). Digits-only variant lives in whatsapp.number. */
  support: {
    phoneDisplay: process.env.NEXT_PUBLIC_SUPPORT_PHONE_DISPLAY || '+1 (555) 450-3532',
  },

  googleMaps: {
    apiKey:
      process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
      '',
  },

  /**
   * Supabase student Google OAuth (publishable URL + key — safe in the browser).
   * Set on Vercel as SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY (no NEXT_PUBLIC_).
   * next.config.js maps those into NEXT_PUBLIC_* for the client bundle.
   * Legacy NEXT_PUBLIC_SUPABASE_* names still work.
   */
  supabase: {
    url:
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      process.env.SUPABASE_URL ||
      '',
    publishableKey:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      '',
  },

  // Environment
  isDevelopment: process.env.NODE_ENV === 'development',
  isProduction: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
} as const;

/**
 * Validate required environment variables
 */
export function validateEnvironment() {
  // NOTE: Next.js only inlines NEXT_PUBLIC_* vars for literal `process.env.NAME`
  // references, so dynamic lookups (process.env[name]) are always undefined in the browser.
  const requiredVars: Record<string, string | undefined> = {
    NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
  };

  const missingVars = Object.keys(requiredVars).filter(name => !requiredVars[name]);

  if (missingVars.length > 0) {
    console.warn('Missing environment variables:', missingVars);
    console.warn('Using default values. Check your .env.local file.');
  }

  return missingVars.length === 0;
}

// Validate environment on import
if (typeof window !== 'undefined') {
  validateEnvironment();
}
