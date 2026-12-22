"use client";
import * as Dialog from "@radix-ui/react-dialog";
import * as Alert from "@radix-ui/react-alert-dialog";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// A panel that slides up from the bottom on phones and sits on the right on large screens.
export function Sheet({ open, onClose, title, description, children, footer, wide }: { open: boolean; onClose: () => void; title: string; description?: string; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content aria-describedby={undefined} className={cn("fixed z-50 flex max-h-[92dvh] flex-col border border-line bg-surface shadow-2xl outline-none inset-x-0 bottom-0 rounded-t-3xl md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:rounded-none md:rounded-l-3xl", wide ? "md:w-[34rem]" : "md:w-[28rem]")}>
          <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-line md:hidden" />
          <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-3">
            <div><Dialog.Title className="text-lg font-bold leading-tight">{title}</Dialog.Title>{description && <Dialog.Description className="mt-0.5 text-xs text-mute">{description}</Dialog.Description>}</div>
            <Dialog.Close aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-full text-mute hover:bg-muted"><X size={18} /></Dialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
          {footer && <div className="safe-bottom border-t border-line bg-surface px-5 py-3">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Confirm({ open, onClose, title, text, action, onConfirm, loading }: { open: boolean; onClose: () => void; title: string; text: string; action: string; onConfirm: () => void; loading?: boolean }) {
  return (
    <Alert.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Alert.Portal>
        <Alert.Overlay className="fixed inset-0 z-[60] bg-black/70" />
        <Alert.Content className="fixed left-1/2 top-1/2 z-[60] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-line bg-surface p-5 shadow-2xl outline-none">
          <Alert.Title className="text-lg font-bold">{title}</Alert.Title>
          <Alert.Description className="mt-2 text-sm text-mute">{text}</Alert.Description>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Alert.Cancel asChild><Button variant="outline">Cancel</Button></Alert.Cancel>
            <Button variant="danger" loading={loading} onClick={onConfirm}>{action}</Button>
          </div>
        </Alert.Content>
      </Alert.Portal>
    </Alert.Root>
  );
}
