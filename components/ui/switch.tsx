"use client";

import * as React from "react";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { cn } from "@/lib/utils";

function Switch({
  className,
  contrast = false,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root> & {
  /**
   * Reforça as bordas do controle para 3:1 contra o cartão. O trilho desligado
   * padrão (`bg-input`) fica em 1,64:1 no tema claro e 1,41:1 no escuro, o que
   * não dá para enxergar. Opcional: as telas que já têm contraste suficiente
   * seguem com o visual padrão.
   */
  contrast?: boolean;
}) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input",
        contrast &&
          "data-[state=unchecked]:bg-outline data-[state=unchecked]:hover:bg-outline/90",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          "pointer-events-none block h-5 w-5 rounded-full bg-background shadow-lg max-sm:shadow-sm ring-0 transition-transform data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0",
          contrast && "ring-1 ring-inset ring-foreground/20",
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
