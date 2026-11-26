import { createClient } from '@supabase/supabase-js';

const rawUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
const supabaseAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();

let cleanUrl = 'https://supabase.co';
try {
  if (rawUrl) {
    cleanUrl = new URL(rawUrl).origin;
  }
} catch {
  cleanUrl = rawUrl;
}

export const supabaseBrowser = createClient(cleanUrl, supabaseAnonKey);
