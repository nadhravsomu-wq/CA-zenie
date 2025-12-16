
import { createClient, SupabaseClient } from '@supabase/supabase-js';

let supabaseInstance: SupabaseClient | null = null;

// Try to initialize from environment variables if available
const envUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const envKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (envUrl && envKey) {
  try {
    supabaseInstance = createClient(envUrl, envKey);
  } catch (e) {
    console.warn("Failed to initialize Supabase from env vars", e);
  }
}

export const initSupabase = (url: string, key: string) => {
  try {
    if (!url || !key) return false;
    supabaseInstance = createClient(url, key);
    return !!supabaseInstance;
  } catch (e) {
    console.error("Invalid Supabase credentials", e);
    return false;
  }
};

export const getSupabase = () => supabaseInstance;

// Helper to auto-connect from LocalStorage (useful for participants in same browser or refresh)
export const tryAutoConnect = () => {
  if (supabaseInstance) return true;
  
  if (typeof window !== 'undefined') {
    const storedUrl = localStorage.getItem('sb_url');
    const storedKey = localStorage.getItem('sb_key');
    if (storedUrl && storedKey) {
      return initSupabase(storedUrl, storedKey);
    }
  }
  return false;
};
