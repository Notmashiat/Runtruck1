// The graphics card's name, once a drawing has been asked it (the landing page's world asks its own, as it is
// built: world3d/quality.ts), so that nothing else need make a drawing of its own only to ask. (Making one, while
// the world's is busy, can hold the page up for a long moment.)
let named: string | null = null;

export const cardName = (): string | null => named;

export function nameCard(name: string) {
  named = name;
}
