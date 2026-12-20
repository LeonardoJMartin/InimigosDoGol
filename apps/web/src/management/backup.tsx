import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { BackupStatus } from '@idg/shared';
import { api, message } from './api';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';

interface BackupContextValue {
  status: BackupStatus | null;
  error: string;
  confirm: () => Promise<void>;
}
const BackupContext = createContext<BackupContextValue | null>(null);

export function BackupProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [error, setError] = useState('');
  const revision = useRef(0);
  useEffect(() => {
    let active = true;
    function refresh() {
      const request = ++revision.current;
      void api<BackupStatus>('admin/backup/status').then((data) => {
        if (active && request === revision.current) { setStatus(data); setError(''); }
      }).catch((failure: unknown) => {
        if (active && request === revision.current) setError(message(failure));
      });
    }
    refresh();
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 60 * 60 * 1000);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      window.clearInterval(timer);
    };
  }, []);
  async function confirm() {
    const result = await api<BackupStatus>('admin/backup/confirm', 'POST');
    revision.current++;
    setStatus(result);
    setError('');
  }
  return <BackupContext.Provider value={{ status, error, confirm }}>{children}</BackupContext.Provider>;
}

function useBackup() {
  const context = useContext(BackupContext);
  if (!context) throw new Error('Configuração de backup indisponível.');
  return context;
}
const formatDate = (value: string) => new Date(value).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

export function BackupReminder() {
  const { status, error } = useBackup();
  if (!status?.overdue && !error) return null;
  return <aside className="backup-reminder" role="status">
    <div><strong>Cópia de segurança externa</strong>
      <p>{error ? 'Não foi possível verificar a última cópia.' : status?.lastExternalBackupAt
        ? 'Faz mais de ' + status.intervalDays + ' dias que uma cópia externa foi confirmada.'
        : 'Nenhuma cópia externa foi confirmada.'}</p></div>
    <Link className="public-link" to="/configuracoes#backup">Gerenciar backup</Link>
  </aside>;
}

export function BackupPanel() {
  const { status, error, confirm } = useBackup();
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState('');
  const [failed, setFailed] = useState('');
  async function saveConfirmation() {
    setPending(true);
    setResult('');
    setFailed('');
    try {
      await confirm();
      setConfirmed(false);
      setResult('Cópia externa confirmada.');
    } catch (failure) { setFailed(message(failure)); }
    finally { setPending(false); }
  }
  return <Card className="management-card" id="backup">
    <h2>Backup manual</h2>
    <p>Baixe uma cópia consistente do banco e guarde-a em um local privado fora da VPS. Ela permite recuperar jogadores, partidas, fotos, avaliações e a conta de gestão.</p>
    <p className="muted">{status?.lastExternalBackupAt
      ? 'Última cópia externa confirmada em ' + formatDate(status.lastExternalBackupAt) + '.'
      : 'Nenhuma cópia externa confirmada.'} O lembrete aparece após {status?.intervalDays ?? 30} dias.</p>
    <div><Button asChild><a href="/api/admin/backup/download" download>Baixar backup SQLite</a></Button></div>
    <label className="check-label"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
      Salvei uma cópia do backup fora da VPS.</label>
    <div><Button variant="outline" disabled={!confirmed || pending} onClick={() => void saveConfirmation()}>Confirmar backup externo</Button></div>
    {(error || failed) && <p role="alert" className="form-error">{failed || error}</p>}
    {result && <p role="status" className="form-success">{result}</p>}
  </Card>;
}
