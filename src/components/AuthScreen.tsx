'use client';

import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';

export function AuthScreen() {
  const [isRegister, setIsRegister] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');

    try {
      if (isRegister) {
        const { error } = await supabaseBrowser.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: fullName.trim() } },
        });
        if (error) throw error;
      } else {
        const { error } = await supabaseBrowser.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro na autenticação.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#09090b', color: '#fafafa', fontFamily: 'sans-serif', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.25rem' }}>
      <div style={{ width: '100%', maxWidth: '400px', backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '1rem', padding: '1.5rem' }}>
        <h1 style={{ fontSize: '1.3rem', fontWeight: 800, color: '#4ade80', margin: '0 0 0.25rem 0', textAlign: 'center' }}>
          LOTOFÁCIL ENGINE V4.1
        </h1>
        <p style={{ fontSize: '0.82rem', color: '#a1a1aa', textAlign: 'center', margin: '0 0 1.25rem 0' }}>
          {isRegister ? 'Crie sua conta para acessar o sistema' : 'Entre com seu e-mail e senha'}
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {isRegister && (
            <input
              type="text"
              required
              placeholder="Seu nome completo"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              style={{ width: '100%', padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid #3f3f46', backgroundColor: '#09090b', color: '#fff', boxSizing: 'border-box' }}
            />
          )}

          <input
            type="email"
            required
            placeholder="Seu e-mail"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{ width: '100%', padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid #3f3f46', backgroundColor: '#09090b', color: '#fff', boxSizing: 'border-box' }}
          />

          <input
            type="password"
            required
            minLength={6}
            placeholder="Sua senha (mínimo 6 caracteres)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{ width: '100%', padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid #3f3f46', backgroundColor: '#09090b', color: '#fff', boxSizing: 'border-box' }}
          />

          {errorMsg && (
            <div style={{ padding: '0.65rem', borderRadius: '0.5rem', backgroundColor: '#450a0a', color: '#fca5a5', fontSize: '0.8rem' }}>
              ❌ {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{ width: '100%', padding: '0.9rem', borderRadius: '0.6rem', border: 'none', backgroundColor: '#16a34a', color: '#fff', fontSize: '0.95rem', fontWeight: 800, cursor: 'pointer' }}
          >
            {loading ? 'Aguarde...' : isRegister ? 'Criar Conta e Entrar' : 'Entrar no Sistema'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => { setIsRegister(!isRegister); setErrorMsg(''); }}
          style={{ marginTop: '1rem', width: '100%', background: 'none', border: 'none', color: '#93c5fd', fontSize: '0.82rem', cursor: 'pointer' }}
        >
          {isRegister ? 'Já tem conta? Faça login' : 'Não tem conta? Cadastre-se grátis'}
        </button>
      </div>
    </div>
  );
}
