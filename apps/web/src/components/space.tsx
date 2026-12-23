import { useEffect, useRef, type ReactNode } from 'react';
import { BrowserRouter, matchPath, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import { FoundationPage, Home, NotFound } from './pages';
import { Shell, type NavigationItem } from './shell';

interface SpaceProps {
  items: NavigationItem[];
  admin?: boolean;
  userName?: string;
  pages?: Record<string, ReactNode>;
  notice?: ReactNode;
}

export function SpaceContent({ items, admin = false, userName, pages = {}, notice }: SpaceProps) {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  const previousPath = useRef(pathname);

  useEffect(() => {
    const currentItem = items.find((item) => matchPath({ path: item.path, end: true }, pathname));
    const spaceTitle = admin ? 'Gestão | Inimigos do Gol' : 'Inimigos do Gol';
    document.title = currentItem?.path === '/'
      ? spaceTitle
      : `${currentItem?.label ?? 'Página indisponível'} | ${spaceTitle}`;

    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      document.getElementById('conteudo')?.focus({ preventScroll: true });
      if (!hash && navigationType !== 'POP') window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [pathname, hash, navigationType, items, admin]);

  return <Shell items={items} admin={admin} userName={userName}>{notice}<Routes>
    <Route path="/" element={pages['/'] ?? <Home items={items} admin={admin} />} />
    {items.filter((item) => item.path !== '/').map((item) => <Route key={item.path} path={item.path} element={pages[item.path] ?? <FoundationPage item={item} admin={admin} />} />)}
    {pages['/ao-vivo'] && !items.some((item) => item.path === '/ao-vivo') && <Route path="/ao-vivo" element={pages['/ao-vivo']} />}
    <Route path="*" element={<NotFound />} />
  </Routes></Shell>;
}

export function Space(props: SpaceProps) {
  return <BrowserRouter><SpaceContent {...props} /></BrowserRouter>;
}
