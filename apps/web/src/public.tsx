import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, useLocation } from 'react-router-dom';
import { CalendarDays, ChartNoAxesColumnIncreasing, ClipboardList, House, Users, Trophy } from 'lucide-react';
import { SpaceContent } from './components/space';
import type { NavigationItem } from './components/shell';
import './styles.css';
import { PublicHome, LineupsPage, RankingsPage, PublicPlayersPage, PublicMatchesPage } from './public/pages';
import { TrophiesPage } from './public/awards';
import { api } from './management/api';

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
  useEffect(() => {
    let current = true;
    let request = 0;
    function refresh() {
      const sequence = ++request;
      void api<{ trophiesPublic: boolean }>('public/visibility').then((data) => { if (current && sequence === request) setVisible(data.trophiesPublic); })
        .catch(() => { if (current && sequence === request) setVisible(false); });
    }
    refresh();
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 5000);
    return () => { current = false; window.removeEventListener('focus', refresh); window.clearInterval(timer); };
  }, [pathname, search]);
  const navigation = visible ? [...items, trophyItem] : items;
  return <SpaceContent items={navigation} pages={{
    '/': <PublicHome items={navigation} />, '/escalacao': <LineupsPage />, '/ranking': <RankingsPage />,
    '/jogadores': <PublicPlayersPage showTrophies={visible} />, '/partidas': <PublicMatchesPage />, '/trofeus': <TrophiesPage />,
  }} />;
}
createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><PublicApp /></BrowserRouter></StrictMode>);
