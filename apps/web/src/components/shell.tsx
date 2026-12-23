import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Link, NavLink, useLocation, useSearchParams } from 'react-router-dom';
import { Crest } from './crest';

export interface NavigationItem {
  label: string;
  path: string;
  icon: LucideIcon;
  description: string;
}

export function currentSeason() {
  return Math.max(2027, Number(new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'America/Sao_Paulo' }).format(new Date())));
}

export function Shell({ items, admin = false, userName, children }: { items: NavigationItem[]; admin?: boolean; userName?: string; children: ReactNode }) {
  const [search] = useSearchParams();
  const { pathname } = useLocation();
  const annual = pathname === '/trofeus';
  const selected = search.get('temporada');
  const filter = (admin && !annual) || (annual && selected === 'all') ? null : selected;
  const label = filter === 'all' ? 'Todo o histórico' : 'Temporada ' + (filter && /^\d{4}$/.test(filter) && Number(filter) >= 2027 ? filter : currentSeason());
  return (
    <div className="site min-h-screen flex flex-col">
      <a className="skip-link" href="#conteudo">Ir para o conteúdo</a>
      <header className="site-header">
        <div className="header-bar content-width">
          <Link to="/" className="brand" aria-label={admin ? 'Início da gestão' : 'Início do Inimigos do Gol'}>
            <Crest />
            <span><span className="brand-name">INIMIGOS <span>DO GOL</span></span><span className="brand-subtitle">{admin ? 'Área de gestão' : 'Futebol Clube'}</span></span>
          </Link>
          <div className="header-details">
            {admin && <span className="session-greeting">{userName ? `Olá, ${userName}!` : 'Olá!'}</span>}
            <span className="season-label">{label}</span>
          </div>
        </div>
        <nav className="content-width primary-nav" aria-label={admin ? 'Navegação administrativa' : 'Navegação pública'}>
          {items.map(({ path, label, icon: Icon }) => (
            <NavLink key={path} to={path} end={path === '/'} className="nav-item"><Icon size={18} aria-hidden="true" />{label}</NavLink>
          ))}
        </nav>
      </header>
      <main id="conteudo" tabIndex={-1} className="content-width flex-1 main-content">{children}</main>
      <footer className="site-footer"><div className="content-width footer-content"><span>Inimigos do Gol</span><span>{label} · {admin ? 'Gestão' : 'Futebol Clube'}</span></div></footer>
    </div>
  );
}
