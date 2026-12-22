import { configureStore } from "@reduxjs/toolkit";
import { api } from "@/lib/api";

export const makeStore = () => configureStore({ reducer: { [api.reducerPath]: api.reducer }, middleware: (gd) => gd().concat(api.middleware) });
export type AppStore = ReturnType<typeof makeStore>;
