import { Bone, Bones, PageSkeleton } from '@dark-avian-labs/ui';
import { useLocation } from 'react-router';

function Tabs() {
  return (
    <div className="flex gap-2">
      <Bones count={3} className="h-9 w-24" />
    </div>
  );
}

function Rails({ count }: { count: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: count }, (_, index) => (
        <Bone key={index} className="h-[4.5rem] w-full" />
      ))}
    </div>
  );
}

export function FleetSkeleton({ label, chrome = true }: { label?: string; chrome?: boolean }) {
  return (
    <PageSkeleton label={label} className="space-y-4">
      {chrome ? <Tabs /> : null}
      <div className="flex gap-14">
        <div className="space-y-2">
          <Bone className="h-4 w-14" />
          <Bone className="h-12 w-24" />
        </div>
        <div className="space-y-2">
          <Bone className="h-4 w-20" />
          <Bone className="h-12 w-20" />
        </div>
      </div>
      <Rails count={5} />
    </PageSkeleton>
  );
}

export function AppDetailSkeleton({ label, chrome = true }: { label?: string; chrome?: boolean }) {
  return (
    <PageSkeleton label={label} className="space-y-4">
      {chrome ? <Tabs /> : null}
      <Bone className="h-52 w-full" />
      <div className="flex flex-wrap gap-3">
        <Bones count={5} className="h-28 min-w-[12rem] flex-1" />
      </div>
    </PageSkeleton>
  );
}

export function ForgejoSkeleton({ label, chrome = true }: { label?: string; chrome?: boolean }) {
  return (
    <PageSkeleton label={label} className="space-y-4">
      {chrome ? (
        <>
          <Tabs />
          <div className="flex flex-wrap gap-3">
            <Bone className="h-10 min-w-[12rem] flex-1" />
            <Bone className="h-10 w-36" />
            <Bone className="h-10 min-w-[10rem] flex-1" />
          </div>
        </>
      ) : null}
      <div className="flex flex-wrap gap-8">
        <Bones count={4} className="h-14 w-28" />
      </div>
      <Bone className="h-64 w-full" />
      <div className="space-y-2">
        <Bones count={6} className="h-8 w-full" />
      </div>
    </PageSkeleton>
  );
}

function LogsSkeleton({ label, chrome = true }: { label?: string; chrome?: boolean }) {
  return (
    <PageSkeleton label={label} className="space-y-4">
      {chrome ? <Tabs /> : null}
      <Bone className="h-10 w-full max-w-md" />
      <div className="space-y-2">
        <Bones count={8} className="h-10 w-full" />
      </div>
    </PageSkeleton>
  );
}

export function SentinelRouteSkeleton() {
  const { pathname } = useLocation();
  if (pathname === '/') return <FleetSkeleton />;
  if (pathname.startsWith('/apps/')) return <AppDetailSkeleton />;
  if (pathname.startsWith('/forgejo')) return <ForgejoSkeleton />;
  if (pathname.startsWith('/logs')) return <LogsSkeleton />;
  return (
    <PageSkeleton className="mx-auto mt-16 max-w-md space-y-4">
      <Bone className="mx-auto h-8 w-48" />
      <Bone className="h-4 w-full" />
      <Bone className="mx-auto h-10 w-28" />
    </PageSkeleton>
  );
}
