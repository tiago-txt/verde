import type { SVGProps } from "react";

type MoveCycleIconProps = SVGProps<SVGSVGElement> & {
  direction: "forward" | "back";
};

/**
 * Calendário com seta e três risquinhos de movimento. Os risquinhos ficam à
 * esquerda, como rastro atrás do calendário. Só a seta é espelhada em
 * `direction: "back"`, então calendário e rastro mantêm o mesmo lugar.
 *
 * Colunas sem sobreposição: rastro em x 1–6, calendário em x 9,5–20,5 e a
 * seta na faixa de baixo (y 19,5).
 */
export function MoveCycleIcon({
  direction,
  ...props
}: MoveCycleIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {/* Rastro de movimento */}
      <path d="M1 8.5h4.5" />
      <path d="M1 11h5" />
      <path d="M1 13.5h4" />

      {/* Calendário */}
      <path d="M12 2.5v2" />
      <path d="M17 2.5v2" />
      <path d="M11.5 4.5h6a2 2 0 0 1 2 2v6.5a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2z" />
      <path d="M11.5 8.5h8" />

      {/* Seta */}
      <g
        transform={
          direction === "back" ? "translate(24 0) scale(-1 1)" : undefined
        }
      >
        <path d="M5 19.5h16" />
        <path d="m18 16.5 3 3-3 3" />
      </g>
    </svg>
  );
}
