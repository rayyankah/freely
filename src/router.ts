export type View = (root: HTMLElement, params: Record<string, string>) => void | (() => void) | Promise<void | (() => void)>;

interface Route {
  pattern: RegExp;
  keys: string[];
  view: View;
}

const routes: Route[] = [];
let cleanup: (() => void) | void;
let root: HTMLElement;
let shownPath = '';
let samePath: (() => void) | null = null;

/** A view with several steps handles Back and Forward between its own steps, so a live call or a draft is not thrown away. */
export function onStepChange(fn: (() => void) | null): void {
  samePath = fn;
}

export function route(path: string, view: View): void {
  const keys: string[] = [];
  const pattern = new RegExp('^' + path.replace(/:([a-zA-Z]+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '/?$');
  routes.push({ pattern, keys, view });
}

export function navigate(to: string, replaceState = false): void {
  if (replaceState) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  void render();
}

export async function render(): Promise<void> {
  if (typeof cleanup === 'function') cleanup();
  cleanup = undefined;
  samePath = null;
  const path = location.pathname;
  shownPath = path;
  for (const r of routes) {
    const m = path.match(r.pattern);
    if (!m) continue;
    const params: Record<string, string> = {};
    r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
    root.innerHTML = '';
    window.scrollTo(0, 0);
    cleanup = await r.view(root, params);
    return;
  }
}

export function start(el: HTMLElement): void {
  root = el;
  window.addEventListener('popstate', () => {
    if (samePath && location.pathname === shownPath) samePath();
    else void render();
  });
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.('a[data-link]') as HTMLAnchorElement | null;
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(a.getAttribute('href') ?? '/');
  });
  void render();
}
