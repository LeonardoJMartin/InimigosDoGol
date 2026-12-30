import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, useLocation } from 'react-router-dom';
import { Activity, CalendarDays, ChartNoAxesColumnIncreasing, ClipboardList, House, Users, Trophy } from 'lucide-react';
import { SpaceContent } from './components/space';
import type { NavigationItem } from './components/shell';
import './styles.css';
import { PublicHome, LineupsPage, RankingsPage, PublicPlayersPage, PublicMatchesPage } from './public/pages';
import { TrophiesPage } from './public/awards';
import { api, poll } from './management/api';
import { LivePage, useLiveMatches } from './components/goal-counter';

const items: NavigationItem[] = [
  { label: 'Início', path: '/', icon: House, description: 'Visão geral da temporada.' },
  { label: 'Escalação', path: '/escalacao', icon: ClipboardList, description: 'Escalação confirmada dos times.' },
  { label: 'Ranking', path: '/ranking', icon: ChartNoAxesColumnIncreasing, description: 'Classificações e desempenho.' },
  { label: 'Jogadores', path: '/jogadores', icon: Users, description: 'Perfis e histórico dos jogadores.' },
  { label: 'Partidas', path: '/partidas', icon: CalendarDays, description: 'Resultados e histórico de jogos.' },
];
const trophyItem: NavigationItem = { label: 'Troféus', path: '/trofeus', icon: Trophy, description: 'Classificações e líderes da temporada.' };

function PublicApp() {
  const { pathname, search } = useLocation();
  const [visible, setVisible] = useState(false);
  useEffect(() => poll(5000, async (signal) => {
    try {
      const data = await api<{ trophiesPublic: boolean }>('public/visibility', 'GET', undefined, signal);
      if (!signal.aborted) setVisible(data.trophiesPublic);
    } catch {
      if (signal.reason?.name !== 'AbortError') setVisible(false);
    }
  }), [pathname, search]);
  const live = useLiveMatches();
  // Gols alteram liveRevision. Só mudanças na escalação exigem reler a temporada.
  const lineupKey = live.loaded ? live.matches.map(match => match.id + ':' + match.revision).join(',') : 'pending';
  const navigation = [...items];
  if (live.matches.length) navigation.splice(2, 0, { label: 'Placar ao vivo', path: '/ao-vivo', icon: Activity, description: 'Gols e assistências da partida.' });
  if (visible) navigation.push(trophyItem);
  return <SpaceContent items={navigation} pages={{
    '/': <PublicHome items={navigation} lineupKey={lineupKey} />, '/escalacao': <LineupsPage lineupKey={lineupKey} />,
    '/ranking': <RankingsPage lineupKey={lineupKey} />,
    '/jogadores': <PublicPlayersPage showTrophies={visible} lineupKey={lineupKey} />,
    '/partidas': <PublicMatchesPage lineupKey={lineupKey} />,
    '/trofeus': <TrophiesPage lineupKey={lineupKey} />, '/ao-vivo': <LivePage live={live} />,
  }} />;
}
createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><PublicApp /></BrowserRouter></StrictMode>);
