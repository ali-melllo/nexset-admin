import { createApi, fetchBaseQuery, type BaseQueryFn, type FetchArgs, type FetchBaseQueryError } from "@reduxjs/toolkit/query/react";

export type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export interface ListArgs { resource: string; page?: number; size?: number; q?: string; sort?: string; dir?: "asc" | "desc"; filters?: Record<string, string> }
export interface ListRes { data: Row[]; count: number; page: number; size: number }
export interface PayRow { kind: "event" | "booking" | "manager"; id: string; player: string; subject: string; amount: number; ref: string; payment_status: string; status: string; created_at: string }
export interface Dashboard {
  counts: Record<"players" | "spots" | "events" | "teams" | "gallery" | "activeGames", number>; pending: Record<"events" | "bookings" | "managers", number>; revenue: Record<"events" | "bookings" | "managers", number>;
  charts?: Record<"games" | "bookings" | "registrations", { label: string; value: number }[]>; nextGames: Row[]; openEvents: Row[]; audit: { id: number; at: string; action: string; entity: string; entity_id: string | null }[];
}
export interface Notif { id: string; type: string; severity: "action" | "info" | "warning"; title: string; subtitle: string; at: string; href: string; count?: number }
export interface StaffRow { user_id: string; player: { id: string; name: string; nick: string } | null; roles: string[] }

const raw = fetchBaseQuery({ baseUrl: "/api/data", headers: { "x-requested-with": "Haikyuu-admin" } });
// A 401 means the login expired: go back to the login screen.
const baseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (args, api, extra) => {
  const r = await raw(args, api, extra);
  if (r.error?.status === 401 && typeof window !== "undefined" && !location.pathname.startsWith("/login")) location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
  return r;
};
export function errMsg(e: unknown): string {
  const x = e as { data?: { error?: string }; status?: number | string; error?: string; message?: string } | undefined;
  return x?.data?.error ?? (x?.status === "FETCH_ERROR" ? "No connection. Check your internet." : x?.status === "PARSING_ERROR" ? "The server sent an unexpected answer." : x?.error ?? x?.message ?? "Something went wrong.");
}
const qs = (o: Record<string, string | number | undefined>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== "") p.set(k, String(v)); const s = p.toString(); return s ? `?${s}` : ""; };

export const api = createApi({
  reducerPath: "api", baseQuery, tagTypes: ["List", "Item", "Dash", "Pay", "Roles", "Audit", "Game", "Push", "Account", "Notif"], keepUnusedDataFor: 60,
  endpoints: (b) => ({
    dashboard: b.query<Dashboard, void>({ query: () => "dashboard", providesTags: ["Dash"] }),
    list: b.query<ListRes, ListArgs>({
      query: ({ resource, page = 1, size = 20, q, sort, dir, filters = {} }) => `${resource}${qs({ page, size, q, sort, dir, ...Object.fromEntries(Object.entries(filters).map(([k, v]) => [`f_${k}`, v])) })}`,
      providesTags: (_r, _e, a) => [{ type: "List", id: a.resource }],
    }),
    item: b.query<{ data: Row }, { resource: string; id: string }>({ query: ({ resource, id }) => `${resource}/${encodeURIComponent(id)}`, providesTags: (_r, _e, a) => [{ type: "Item", id: `${a.resource}:${a.id}` }] }),
    create: b.mutation<{ data: Row }, { resource: string; body: Row }>({ query: ({ resource, body }) => ({ url: resource, method: "POST", body }), invalidatesTags: (_r, _e, a) => [{ type: "List", id: a.resource }, "Dash"] }),
    update: b.mutation<{ data: Row }, { resource: string; id: string; body: Row }>({ query: ({ resource, id, body }) => ({ url: `${resource}/${encodeURIComponent(id)}`, method: "PATCH", body }), invalidatesTags: (_r, _e, a) => [{ type: "List", id: a.resource }, { type: "Item", id: `${a.resource}:${a.id}` }, "Dash", "Pay"] }),
    remove: b.mutation<{ ok: true }, { resource: string; id: string }>({ query: ({ resource, id }) => ({ url: `${resource}/${encodeURIComponent(id)}`, method: "DELETE" }), invalidatesTags: (_r, _e, a) => [{ type: "List", id: a.resource }, "Dash", "Pay"] }),
    payments: b.query<{ data: PayRow[]; count: number }, { status: string; kind: string }>({ query: (a) => `payments${qs(a)}`, providesTags: ["Pay"] }),
    payAction: b.mutation<{ ok: true }, { kind: string; id: string; action: "confirm" | "reject" | "mark_paid" | "mark_unpaid" }>({ query: (body) => ({ url: "payments", method: "POST", body }), invalidatesTags: ["Pay", "Dash", "Notif", { type: "List", id: "registrations" }, { type: "List", id: "bookings" }, { type: "List", id: "applications" }, { type: "List", id: "teams" }] }),
    decideApplication: b.mutation<{ ok: true; team_id?: string }, { id: string; approve: boolean }>({ query: ({ id, approve }) => ({ url: `application-actions/${id}`, method: "POST", body: { approve } }), invalidatesTags: ["Pay", "Dash", "Notif", { type: "List", id: "applications" }, { type: "List", id: "teams" }] }),
    staff: b.query<{ data: StaffRow[] }, void>({ query: () => "roles", providesTags: ["Roles"] }),
    setRole: b.mutation<{ ok: true }, { player_id: string; role: "admin" | "organizer"; grant: boolean }>({ query: (body) => ({ url: "roles", method: "POST", body }), invalidatesTags: ["Roles", "Audit"] }),
    audit: b.query<ListRes, { page: number; q: string }>({ query: (a) => `audit${qs({ ...a, size: 30 })}`, providesTags: ["Audit"] }),
    gamePlayers: b.query<{ data: { player_id: string; joined_at: string; player: { id: string; name: string; nick: string } | null }[] }, string>({ query: (id) => `game-actions/${id}`, providesTags: (_r, _e, id) => [{ type: "Game", id }] }),
    gameAction: b.mutation<{ ok: true }, { id: string; action: "cancel" | "reopen" | "reset_score" | "remove_player" | "add_player"; player_id?: string }>({
      query: ({ id, ...body }) => ({ url: `game-actions/${id}`, method: "POST", body }), invalidatesTags: (_r, _e, a) => [{ type: "Game", id: a.id }, { type: "List", id: "games" }, "Dash"],
    }),
    accountInfo: b.query<{ email: string; last_sign_in_at: string | null; banned_until: string | null }, string>({ query: (id) => `accounts/${encodeURIComponent(id)}`, providesTags: (_r, _e, id) => [{ type: "Account", id }] }),
    accountAction: b.mutation<{ ok: true }, { id: string; action: "password" | "disable" | "enable"; password?: string }>({ query: ({ id, ...body }) => ({ url: `accounts/${encodeURIComponent(id)}`, method: "POST", body }), invalidatesTags: (_r, _e, a) => [{ type: "Account", id: a.id }, "Audit"] }),
    notifications: b.query<{ items: Notif[]; pending: number; generatedAt: string }, void>({ query: () => "notifications", providesTags: ["Notif"] }),
    pushInfo: b.query<{ devices: number; configured: boolean }, void>({ query: () => "notify", providesTags: ["Push"] }),
    sendPush: b.mutation<{ sent: number; failed: number }, { title: string; body: string; url: string; player_id?: string }>({ query: (body) => ({ url: "notify", method: "POST", body }), invalidatesTags: ["Push", "Audit"] }),
    upload: b.mutation<{ url: string }, File>({ query: (file) => { const f = new FormData(); f.append("file", file); return { url: "upload", method: "POST", body: f }; } }),
  }),
});
export const { useNotificationsQuery, useAccountInfoQuery, useAccountActionMutation, useDashboardQuery, useListQuery, useLazyListQuery, useItemQuery, useCreateMutation, useUpdateMutation, useRemoveMutation, usePaymentsQuery, usePayActionMutation, useDecideApplicationMutation, useStaffQuery, useSetRoleMutation, useAuditQuery, useGamePlayersQuery, useGameActionMutation, usePushInfoQuery, useSendPushMutation, useUploadMutation } = api;
