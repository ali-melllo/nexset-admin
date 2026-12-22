export const metadata = { title: "Offline" };
export default function Offline() {
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center"><div><div className="text-5xl">📡</div><h1 className="mt-4 text-2xl font-bold">You are offline</h1><p className="mt-2 text-sm text-mute">The admin panel needs an internet connection. Reconnect and try again.</p>
      <a href="/" className="mt-6 inline-block rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white">Try again</a></div></div>
  );
}
