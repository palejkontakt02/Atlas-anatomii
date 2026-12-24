// Poziom jakości grafiki: 'high' (włókna, połysk) albo 'low' (telefony). Adres wygrywa: ?quality=low|high.
export function pickQuality(search = '', coarsePointer = false) {
  const q = new URLSearchParams(search).get('quality');
  if (q === 'low' || q === 'high') return q;
  return coarsePointer ? 'low' : 'high';
}

/** Jakość dla bieżącej strony (przeglądarka). */
export function currentQuality() {
  if (typeof window === 'undefined') return 'high';
  const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  return pickQuality(window.location.search, coarse);
}
