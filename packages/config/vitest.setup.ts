import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

// `findByRole` recalcule l'accessibilité de tout l'écran à chaque essai : sur une machine chargée,
// un seul essai peut dépasser la seconde accordée par défaut.
configure({ asyncUtilTimeout: 4000 });

afterEach(() => cleanup());

// Mantine lit ces API navigateur, absentes de happy-dom.
if (typeof window !== "undefined") {
  window.matchMedia ??= (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
