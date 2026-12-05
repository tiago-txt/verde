/**
 * Contorno tracejado para o card de subcategoria na grade de escolha.
 *
 * Um SVG em vez de `border-style: dashed`: o tracejado nativo quebra nos cantos
 * arredondados e some à distância. O `vector-effect` mantém a espessura e o
 * espaçamento em pixels reais mesmo com o `preserveAspectRatio="none"`, que é o
 * que permite o traço acompanhar o card de qualquer proporção.
 */
export function SubcategoriaOutline() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full text-border"
    >
      <rect
        x="0.8"
        y="0.8"
        width="98.4"
        height="98.4"
        rx="11"
        ry="11"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeDasharray="5 5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
