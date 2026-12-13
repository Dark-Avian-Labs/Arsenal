import { Bone, Bones, PageSkeleton } from '@dark-avian-labs/ui';
import { useLocation } from 'react-router';

function TableRows({ count }: { count: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-3">
          <Bone className="h-10 w-10 shrink-0" />
          <Bone className="h-4 min-w-0 flex-1" />
          <Bone className="h-4 w-14 shrink-0" />
          <Bone className="h-4 w-20 shrink-0" />
          <Bone className="hidden h-4 w-16 shrink-0 sm:block" />
        </div>
      ))}
    </div>
  );
}

function SelectorSkeleton({ label }: { label?: string }) {
  return (
    <PageSkeleton label={label} className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Bones count={3} className="h-40" />
    </PageSkeleton>
  );
}

export function WarframeSkeleton({ label }: { label?: string }) {
  return (
    <PageSkeleton label={label} className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Bones count={10} className="h-9 w-24" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Bone className="h-4 w-56" />
        <div className="ml-auto flex gap-2">
          <Bones count={3} className="h-8 w-32" />
        </div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-2">
        <Bones count={8} className="h-28" />
      </div>
    </PageSkeleton>
  );
}

export function Epic7Skeleton({ label }: { label?: string }) {
  return (
    <PageSkeleton label={label} className="space-y-4">
      <div className="flex gap-2">
        <Bones count={2} className="h-9 w-28" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Bones count={10} className="h-8 w-8 rounded-full" />
        <Bone className="ml-auto h-4 w-24" />
      </div>
      <TableRows count={12} />
    </PageSkeleton>
  );
}

export function WorSkeleton({ label }: { label?: string }) {
  return (
    <PageSkeleton label={label} className="space-y-4">
      <div className="flex gap-2">
        <Bones count={3} className="h-9 w-28" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Bones count={14} className="h-8 w-8 rounded-full" />
      </div>
      <div className="flex gap-4">
        <Bones count={3} className="h-4 w-20" />
      </div>
      <TableRows count={12} />
    </PageSkeleton>
  );
}

export function WorRowsSkeleton({ label }: { label?: string }) {
  return (
    <PageSkeleton label={label}>
      <TableRows count={8} />
    </PageSkeleton>
  );
}

function CardSkeleton({ label }: { label?: string }) {
  return (
    <PageSkeleton label={label} className="mx-auto mt-16 max-w-md space-y-4">
      <Bone className="mx-auto h-8 w-56" />
      <Bone className="h-4 w-full" />
      <Bone className="h-4 w-5/6" />
      <div className="flex justify-center gap-3 pt-2">
        <Bone className="h-10 w-36" />
        <Bone className="h-10 w-24" />
      </div>
    </PageSkeleton>
  );
}

export function CodexRouteSkeleton() {
  const { pathname } = useLocation();
  if (pathname === '/home') return <SelectorSkeleton />;
  if (pathname.startsWith('/warframe') && !pathname.includes('/admin')) return <WarframeSkeleton />;
  if (pathname.startsWith('/epic7') && !pathname.includes('/admin')) return <Epic7Skeleton />;
  if (pathname.startsWith('/wor')) return <WorSkeleton />;
  if (
    pathname.startsWith('/sign-in') ||
    pathname.startsWith('/sign-up') ||
    pathname === '/' ||
    pathname === '/legal'
  ) {
    return <CardSkeleton />;
  }
  return <CardSkeleton />;
}
