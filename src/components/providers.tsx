"use client";
import { useRef } from "react";
import { Provider } from "react-redux";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import { makeStore, type AppStore } from "@/lib/store";
import PwaRegister from "@/components/pwa";

export default function Providers({ children }: { children: React.ReactNode }) {
  const store = useRef<AppStore>(null);
  if (!store.current) store.current = makeStore();
  return (
    <Provider store={store.current}>
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} storageKey="nx-admin-theme">
        {children}<PwaRegister /><Toaster position="top-center" richColors closeButton toastOptions={{ className: "!rounded-2xl" }} />
      </ThemeProvider>
    </Provider>
  );
}
