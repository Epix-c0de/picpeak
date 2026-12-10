import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { getEpixSupabase } from '../lib/supabase';
import { epixAuth } from '../lib/api';

export default function EpixLoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    try {
      const supabase = getEpixSupabase();
      void supabase.auth.getSession()
        .then(async ({ data, error: sessionError }) => {
          if (sessionError) throw sessionError;
          if (!data.session) return;
          await epixAuth.session();
          if (active) navigate('/epix/analytics', { replace: true });
        })
        .catch((err: unknown) => {
          if (!active) return;
          if (axios.isAxiosError(err) && typeof err.response?.data?.error === 'string') {
            setError(err.response.data.error);
          } else {
            setError(err instanceof Error ? err.message : 'Unable to verify your session.');
          }
        });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Supabase is not configured.');
    }

    return () => { active = false; };
  }, [navigate]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError('');

    let supabase: ReturnType<typeof getEpixSupabase> | undefined;
    try {
      supabase = getEpixSupabase();
      const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
      if (authError) throw authError;

      await epixAuth.session();
      navigate('/epix/analytics', { replace: true });
    } catch (err) {
      const message = axios.isAxiosError(err) && typeof err.response?.data?.error === 'string'
        ? err.response.data.error
        : err instanceof Error ? err.message : 'Login failed. Please try again.';
      if (supabase) {
        const { error: signOutError } = await supabase.auth.signOut();
        setError(signOutError ? `${message} ${signOutError.message}` : message);
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-100 px-4 dark:bg-neutral-950">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-xl border border-neutral-200 bg-white p-7 shadow-lg dark:border-neutral-800 dark:bg-neutral-900">
        <div>
          <h1 className="text-2xl font-bold">Epix Admin</h1>
          <p className="mt-1 text-sm text-neutral-500">Sign in with your shared Epix account.</p>
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
        <label className="block text-sm">
          Email
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="mt-1 w-full rounded-lg border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700"
          />
        </label>
        <label className="block text-sm">
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-1 w-full rounded-lg border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700"
          />
        </label>
        <button type="submit" disabled={loading} className="w-full rounded-lg bg-accent-dark px-4 py-2.5 font-semibold text-white disabled:opacity-60">
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  );
}
