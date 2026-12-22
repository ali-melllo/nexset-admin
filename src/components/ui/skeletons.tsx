import { cn } from "@/lib/utils";
import Skeleton from "./skeleton";

export const HeadingSkeleton = () => (
  <div role="status" aria-label="Loading"><Skeleton className="h-8 w-56" /><Skeleton className="mt-2 h-4 w-72 max-w-full" /></div>
);
export const ListSkeleton = ({ count = 4, className = "h-28" }: { count?: number; className?: string }) => (
  <div className="space-y-3" role="status" aria-label="Loading">{Array.from({ length: count }, (_, i) => <Skeleton key={i} className={cn("rounded-2xl", className)} />)}</div>
);
export const GridSkeleton = ({ count = 6, className = "h-36" }: { count?: number; className?: string }) => (
  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Loading">{Array.from({ length: count }, (_, i) => <Skeleton key={i} className={cn("rounded-2xl", className)} />)}</div>
);
export const StatsSkeleton = () => (
  <div className="grid grid-cols-2 gap-3 md:grid-cols-3" role="status" aria-label="Loading">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}</div>
);
