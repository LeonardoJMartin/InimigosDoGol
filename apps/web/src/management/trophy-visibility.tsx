import { useEffect, useState } from 'react';
import { Card } from '../components/ui/card';
import { api, message } from './api';

export function TrophyVisibility() {
  const [visible, setVisible] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    void api<{ trophiesPublic: boolean }>('admin/visibility').then((data) => { if (current) setVisible(data.trophiesPublic); })
      .catch((err) => { if (current) setError(message(err)); });
    return () => { current = false; };
  }, []);
  async function update(value: boolean) {
    const previous = visible;
    setBusy(true); setError('');
    setVisible(value);
    try { setVisible((await api<{ trophiesPublic: boolean }>('admin/visibility', 'PUT', { trophiesPublic: value })).trophiesPublic); }
    catch (err) { setVisible(previous); setError(message(err)); }
    finally { setBusy(false); }
  }
  return <Card className="management-card"><h2>Visibilidade dos troféus</h2><p>Controle a divulgação de rankings, líderes e conquistas históricas no site público.</p>
    <label className="check-label"><input type="checkbox" checked={visible ?? false} disabled={visible === undefined || busy} onChange={(e) => void update(e.target.checked)} />Divulgar troféus no site público</label>
    <p role="status">{visible === undefined ? 'Carregando configuração…' : busy ? 'Salvando configuração…' : visible ? 'Divulgação pública habilitada.' : 'Divulgação pública desabilitada.'}</p>
    {error && <p className="form-error" role="alert">{error}</p>}</Card>;
}
