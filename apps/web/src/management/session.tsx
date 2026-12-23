import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api, message } from './api';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Crest } from '../components/crest';

interface SessionUser {
  name: string;
}

export function Session({ children }: { children: (user: SessionUser) => ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  useEffect(() => {
    api<{ user: SessionUser } | null>('auth/get-session').then((session) => setUser(session?.user ?? null))
      .catch((error: unknown) => { setError(message(error)); setUser(null); });
  }, []);
  async function login(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const session = await api<{ user: SessionUser }>('auth/sign-in/email', 'POST', { email, password });
      setUser(session.user);
      setPassword('');
    } catch (failure) { setError(message(failure)); } finally { setPending(false); }
  }
  async function logout() {
    try { await api('auth/sign-out', 'POST', {}); setUser(null); }
    catch (failure) { setError(message(failure)); }
  }
  if (user === undefined) return <main className="content-width main-content"><p role="status">Carregando sessão…</p></main>;
  if (user) return <>{children(user)}<div className="content-width session-actions">{error && <p role="alert">{error}</p>}<Button variant="outline" onClick={() => void logout()}>Sair da gestão</Button></div></>;
  return <main className="login-screen">
    <Card className="login-card"><Crest /><h1 className="page-title">Acesso à gestão</h1>
      <p className="page-description">Entre com a conta administrativa do Inimigos do Gol.</p>
      <form onSubmit={(event) => void login(event)} className="form-stack">
        <label>E-mail<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Senha<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <Button disabled={pending} type="submit">{pending ? 'Entrando…' : 'Entrar'}</Button>
      </form>
    </Card>
  </main>;
}
