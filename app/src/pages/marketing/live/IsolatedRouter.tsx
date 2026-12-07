import type { ReactNode } from 'react';
import { MemoryRouter, UNSAFE_LocationContext, UNSAFE_RouteContext } from 'react-router-dom';

// A router of the live demo's own, inside the website's router.
//
// react-router (7.x) refuses a <Router> inside another: it checks for the
// outer one's location context. The demo is not part of the website's
// routes, though: it is a separate app with its own history, held in memory.
// So, around a MemoryRouter, the outer router's location and route matches
// are put out of reach (the contexts' empty values, as at the top of a page):
// the demo's Links, useParams and useSearchParams work on its own memory
// history, its <Routes> match from the root, and nothing it does reaches the
// address bar or the website's history.
const NO_ROUTE = { outlet: null, matches: [], isDataRoute: false };

export function IsolatedRouter({ path, children }: { path: string; children: ReactNode }) {
  return (
    <UNSAFE_LocationContext.Provider value={null as never}>
      <UNSAFE_RouteContext.Provider value={NO_ROUTE}>
        <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
      </UNSAFE_RouteContext.Provider>
    </UNSAFE_LocationContext.Provider>
  );
}
