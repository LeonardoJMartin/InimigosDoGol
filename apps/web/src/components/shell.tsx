import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { Crest } from './crest';

export interface NavigationItem {
  label: string;
  path: string;
  icon: LucideIcon;
  description: string;
}

export function Shell({ items, admin = false, children }: { items: NavigationItem[]; admin?: boolean; children: ReactNode }) {
  return (
    <div className="site min-h-screen flex flex-col">
      <a className="skip-link" href="#conteudo">Ir para o conteúdo</a>
      <header className="site-header">
        <div className="header-bar content-width">
          <Link to="/" className="brand" aria-label={admin ? 'Início da gestão' : 'Início do Inimigos do Gol'}>
            <Crest />
            <span><span className="brand-name">INIMIGOS <span>DO GOL</span></span><span className="brand-subtitle">{admin ? 'Área de gestão' : 'Futebol society'}</span></span>
          </Link>
          <span className="season-label">Temporada 2027</span>
        </div>
        <nav className="content-width primary-nav" aria-label={admin ? 'Navegação administrativa' : 'Navegação pública'}>
          {items.map(({ path, label, icon: Icon }) => (
            <NavLink key={path} to={path} end={path === '/'} className="nav-item"><Icon size={18} aria-hidden="true" />{label}</NavLink>
          ))}
        </nav>
      </header>
      <main id="conteudo" tabIndex={-1} className="content-width flex-1 main-content">{children}</main>
      <footer className="site-footer"><div className="content-width footer-content"><span>Inimigos do Gol</span><span>Temporada 2027 · {admin ? 'Gestão' : 'Futebol society'}</span></div></footer>
    </div>
  );
}
