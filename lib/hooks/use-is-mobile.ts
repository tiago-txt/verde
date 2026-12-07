"use client";

import { useEffect, useState } from "react";

type UseIsMobileOptions = {
  /**
   * Lê a largura já no primeiro render. Use só em componentes que nunca são
   * renderizados no servidor (ex.: modal importado com `ssr: false`); assim o
   * mobile não monta o layout de desktop por um instante antes do efeito.
   */
  immediate?: boolean;
};

/** Detecta viewport mobile (abaixo de sm do Tailwind). */
export function useIsMobile(options?: UseIsMobileOptions): boolean {
  const immediate = options?.immediate ?? false;
  const [isMobile, setIsMobile] = useState(() => {
    if (!immediate || typeof window === "undefined") return false;
    return window.matchMedia("(max-width: 639px)").matches;
  });

  useEffect(() => {
    const media = window.matchMedia("(max-width: 639px)");
    const update = () => setIsMobile(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return isMobile;
}
