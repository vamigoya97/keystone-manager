"use client"

import * as React from "react"
import { InfoIcon } from "lucide-react"
import { Tooltip as TooltipPrimitive } from "radix-ui"
import { cn, kitContainer } from "@/lib/utils"

/** Explanations never take the pointer: what's under one stays clickable (see also globals.css). */
function TooltipProvider({ delayDuration = 250, ...props }: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return <TooltipPrimitive.Provider delayDuration={delayDuration} disableHoverableContent {...props} />
}

function TooltipContent({ className, sideOffset = 6, children, ...props }: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal container={kitContainer()}>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        collisionPadding={12}
        className={cn(
          "z-[60] w-max max-w-72 rounded-md border bg-popover px-3 py-2 text-left text-xs leading-relaxed font-normal tracking-normal text-pretty whitespace-normal normal-case text-popover-foreground shadow-md motion-safe:animate-in motion-safe:fade-in-0",
          className
        )}
        {...props}
      >
        {children}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  )
}

/** Only keyboard focus opens it, not the focus a closing menu or a click hands back. */
const keyboardOnly = (e: React.FocusEvent) => {
  if (!(e.target as Element).matches(":focus-visible")) e.preventDefault()
}

/**
 * An explanation on hover (or keyboard focus) of one element. The element must accept a ref
 * and props; one that styles itself by data-state (tabs, toggles) needs it on a span inside.
 */
function Tip({ text, side, children }: { text?: string; side?: "top" | "right" | "bottom" | "left"; children: React.ReactElement }) {
  if (!text) return children
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild onFocus={keyboardOnly}>
        {children}
      </TooltipPrimitive.Trigger>
      <TooltipContent side={side}>{text}</TooltipContent>
    </TooltipPrimitive.Root>
  )
}

/**
 * A feature's name with its explanation on hover. The small icon says there is one, takes
 * keyboard focus, and opens it with a tap where there's no hover. `subtle` shows the icon
 * only on hover, for dense lists of controls.
 */
function HelpLabel({ help, subtle, children }: { help?: string; subtle?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false)
  if (!help) return <>{children}</>
  return (
    <TooltipPrimitive.Root open={open} onOpenChange={setOpen}>
      <TooltipPrimitive.Trigger asChild onFocus={keyboardOnly}>
        <span className="group/help inline-flex w-fit cursor-help items-center gap-1.5">
          {children}
          <span
            role="img"
            aria-label={help}
            tabIndex={0}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              // Inside a field's label: don't hand the click to its input.
              e.preventDefault()
              e.stopPropagation()
              setOpen(true)
            }}
            className={cn(
              "shrink-0 rounded-full text-muted-foreground/60 transition-opacity group-hover/help:text-foreground",
              subtle && "opacity-0 group-hover/help:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
            )}
          >
            <InfoIcon className="size-3.5" aria-hidden />
          </span>
        </span>
      </TooltipPrimitive.Trigger>
      <TooltipContent>{help}</TooltipContent>
    </TooltipPrimitive.Root>
  )
}

export { TooltipProvider, Tip, HelpLabel }
