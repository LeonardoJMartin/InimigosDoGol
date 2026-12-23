import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, CalendarDays, ClipboardList, House, Settings, Trophy, Users } from 'lucide-react';
import { Space } from './components/space';
import type { NavigationItem } from './components/shell';
import { Session } from './management/session';
import { PlayersPage } from './management/players';
import { MatchesPage, SeasonsPage } from './management/matches';
import { BackupPanel, BackupProvider, BackupReminder } from './management/backup';
import { TrophyVisibility } from './management/trophy-visibility';
import { TrophiesPage } from './public/awards';
import './styles.css';
import { LivePage, useLiveMatches } from './components/goal-counter';

const items: NavigationItem[] = [
  { label: 'Início', path: '/', icon: House, description: 'Painel de gestão.' },
  { label: 'Jogadores', path: '/jogadores', icon: Users, description: 'Cadastro e manutenção dos jogadores.' },
  { label: 'Escalação', path: '/escalacao', icon: ClipboardList, description: 'Seleção semanal e montagem manual.' },
  { label: 'Partidas', path: '/partidas', icon: CalendarDays, description: 'Registro e correções de resultados.' },
  { label: 'Troféus', path: '/trofeus', icon: Trophy, description: 'Classificações simbólicas da temporada.' },
  { label: 'Configurações', path: '/configuracoes', icon: Settings, description: 'Calibração do rating, temporadas, troféus e backup.' },
];

function AdminApp({ userName }: { userName: string }) {
  const live = useLiveMatches(true);
  const navigation = [...items];
  if (live.matches.length) navigation.splice(3, 0, { label: 'Placar ao vivo', path: '/ao-vivo', icon: Activity, description: 'Registrar gols e assistências durante a partida.' });
  return <Space items={navigation} admin userName={userName} notice={<BackupReminder />} pages={{
  '/jogadores': <PlayersPage />, '/escalacao': <MatchesPage key="lineup" lineup />, '/partidas': <MatchesPage key="matches" />,
  '/trofeus': <TrophiesPage admin />, '/ao-vivo': <LivePage admin live={live} />,
  '/configuracoes': <div className="form-stack"><SeasonsPage /><TrophyVisibility /><BackupPanel /></div>,
}} />;
}
createRoot(document.getElementById('root')!).render(
  <StrictMode><Session>{(user) => <BackupProvider><AdminApp userName={user.name.trim()} /></BackupProvider>}</Session></StrictMode>,
);
