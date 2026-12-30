import { useEffect, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { api, poll } from './api';

type Visibility = { trophiesPublic: boolean };

export function TrophyVisibility() {
  const [visible, setVisible] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const [writeFailed, setWriteFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const revision = useRef(0);
  useEffect(() => {
    if (busy) return;
    const request = revision.current;
    return poll(5000, async signal => {
      try {
        const data = await api<Visibility>('admin/visibility', 'GET', undefined, signal);
        if (request !== revision.current || signal.aborted) return;
        setVisible(data.trophiesPublic);
        setReadFailed(false);
      } catch {
        if (request !== revision.current || signal.reason?.name === 'AbortError') return;
        setVisible(undefined);
        setReadFailed(true);
      }
    });
  }, [busy, retry]);
  async function update(value: boolean) {
    revision.current++;
    setBusy(true); setWriteFailed(false);
    setVisible(value);
    try {
      const data = await api<Visibility>('admin/visibility', 'PUT', { trophiesPublic: value }, AbortSignal.timeout(15000));
      setVisible(data.trophiesPublic);
    } catch {
      // O servidor pode ter gravado antes de a conexão cair.
      setVisible(undefined);
      setWriteFailed(true);
    } finally {
      setBusy(false);
      setRetry(n => n + 1);
    }
  }
  return <Card className="management-card"><h2>Visibilidade dos troféus</h2><p>Controle a divulgação de rankings, líderes e conquistas históricas no site público.</p>
    <label className="check-label"><input type="checkbox" checked={visible ?? false} disabled={visible === undefined || busy}
      ref={box => { if (box) box.indeterminate = visible === undefined; }}
      onChange={(e) => void update(e.target.checked)} />Divulgar troféus no site público</label>
    {readFailed ? <>
      <p className="form-error" role="alert">Não foi possível confirmar a visibilidade dos troféus.</p>
      <Button variant="outline" onClick={() => setRetry(n => n + 1)}>Consultar novamente</Button>
    </> : <p role="status">{visible === undefined ? 'Consultando configuração…' : busy ? 'Salvando configuração…' : visible ? 'Divulgação pública habilitada.' : 'Divulgação pública desabilitada.'}</p>}
    {writeFailed && !readFailed && <p className="form-error" role="alert">Falha na resposta da gravação. Confira o estado consultado no servidor.</p>}</Card>;
}
