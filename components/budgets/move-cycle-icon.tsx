import type { SVGProps } from "react";

type MoveCycleIconProps = SVGProps<SVGSVGElement> & {
  direction: "forward" | "back";
};

/**
 * Calendário com seta e três risquinhos de movimento. Parte da geometria do
 * `CalendarArrowRight` do lucide, mas abre o canto inferior direito para a
 * seta e o rastro. `direction: "back"` espelha o ícone inteiro, então as duas
 * setas são simétricas por construção.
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
      <g
        transform={
          direction === "back" ? "translate(24 0) scale(-1 1)" : undefined
        }
      >
        {/* Calendário */}
        <path d="M4.5 2.5v2.5" />
        <path d="M10 2.5v2.5" />
        <path d="M2 7.5h11" />
        <path d="M13 9.5V5a1.5 1.5 0 0 0-1.5-1.5h-8A1.5 1.5 0 0 0 2 5v8a1.5 1.5 0 0 0 1.5 1.5H8" />
        {/* Rastro de movimento */}
        <path d="M15.5 6.5h5" />
        <path d="M15.5 9.5h6" />
        <path d="M15.5 12.5h4.5" />
        {/* Seta */}
        <path d="M9 19h11" />
        <path d="m16.5 16 3 3-3 3" />
      </g>
    </svg>
  );
}
