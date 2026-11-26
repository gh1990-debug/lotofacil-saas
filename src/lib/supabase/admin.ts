import { createClient } from '@supabase/supabase-js';

export function createAdminClient() {
  const rawUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!rawUrl || !serviceRoleKey) {
    throw new Error('Faltam as chaves do Supabase nas variáveis de ambiente.');
  }

  // Extrai estritamente https://[projeto].supabase.co removendo barras ou caminhos extras
  let cleanUrl = rawUrl;
  try {
    const parsed = new URL(rawUrl);
    cleanUrl = parsed.origin;
  } catch {
    throw new Error(`A URL do Supabase salva na Vercel está inválida: "${rawUrl}"`);
  }

  return createClient(cleanUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
