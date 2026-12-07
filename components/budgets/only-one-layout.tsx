"use client";

import { useEffect, useState } from "react";
import { useIsMobile } from "@/lib/hooks/use-is-mobile";

type MobileProps = {
  /** Conteúdo empilhado do mobile. */
  mobile: React.ReactNode;
  /** Conteúdo em cartões do desktop. */
  desktop: React.ReactNode;
};

/**
 * Escolhe UM dos layouts. Não dá para renderizar os dois e esconder um com
 * CSS: os campos teriam os mesmos ids duas vezes no DOM (o escondido continua
 * lá), o que quebra `htmlFor` e os testes de id único.
 *
 * O `immediate` lê a largura já no primeiro render porque este bloco só é
 * montado no cliente (o modal é importado sem SSR).
 */
export function SomenteUmLayout({ mobile, desktop }: MobileProps) {
  const isMobile = useIsMobile();
  const [montado, setMontado] = useState(false);

  useEffect(() => setMontado(true), []);

  // Até saber a largura, nada de campos duplicados: só o mobile (que é o
  // caminho seguro antes da media query responder).
  if (!montado) return <>{mobile}</>;
  return <>{isMobile ? mobile : desktop}</>;
}
