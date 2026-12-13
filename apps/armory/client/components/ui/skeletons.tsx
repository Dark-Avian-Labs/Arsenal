import { Bone, Bones, PageSkeleton } from '@dark-avian-labs/ui';
import { useLocation } from 'react-router';

function ListRows({ count, thumb }: { count: number; thumb: string }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-4">
          <Bone className={`${thumb} shrink-0`} />
          <div className="min-w-0 flex-1 space-y-2">
            <Bone className="h-4 w-1/3" />
            <Bone className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CatalogSkeleton({ label, chrome = true }: { label?: string; chrome?: boolean }) {
  return (
    <PageSkeleton label={label} className="space-y-4">
      {chrome ? (
        <div className="flex flex-wrap gap-2">
          <Bones count={6} className="h-9 w-24" />
        </div>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Bones count={12} className="h-[9.5rem] w-[9.5rem]" />
      </div>
    </PageSkeleton>
  );
}

export function MyBuildsSkeleton({ label }: { label?: string }) {
  return (
    <PageSkeleton label={label} className="flex gap-6">
      <div className="min-w-0 flex-1 space-y-4">
        <div className="space-y-2">
          <Bone className="h-9 w-full" />
          <Bones count={3} className="h-12 w-full" />
        </div>
        <div className="space-y-3">
          <Bone className="h-8 w-36" />
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="flex items-center gap-4">
              <Bone className="h-14 w-14 shrink-0" />
              <div className="min-w-0 flex-1 space-y-2">
                <Bone className="h-4 w-1/3" />
                <Bone className="h-3 w-1/4" />
              </div>
              <Bone className="h-6 w-16" />
              <Bone className="h-6 w-10" />
            </div>
          ))}
        </div>
      </div>
      <div className="hidden w-80 shrink-0 space-y-4 lg:block">
        <Bone className="h-24 w-full" />
        <Bone className="h-48 w-full" />
      </div>
    </PageSkeleton>
  );
}

export function FavoritesSkeleton({ label }: { label?: string }) {
  return (
    <PageSkeleton label={label} className="space-y-4">
      <Bone className="h-12 w-full" />
      <ListRows count={5} thumb="h-14 w-14" />
    </PageSkeleton>
  );
}

export function UserBuildsSkeleton({ label }: { label?: string }) {
  return (
    <PageSkeleton label={label} className="space-y-4">
      <Bone className="h-12 w-full" />
      <Bone className="h-8 w-40" />
      <ListRows count={4} thumb="h-14 w-14" />
    </PageSkeleton>
  );
}

export function EquipmentBuildsSkeleton({
  label,
  chrome = true,
}: {
  label?: string;
  chrome?: boolean;
}) {
  return (
    <PageSkeleton label={label} className="space-y-4">
      {chrome ? (
        <div className="flex items-center gap-3">
          <Bone className="h-9 w-9" />
          <div className="space-y-2">
            <Bone className="h-5 w-48" />
            <Bone className="h-3 w-24" />
          </div>
        </div>
      ) : null}
      <ListRows count={4} thumb="h-20 w-20" />
    </PageSkeleton>
  );
}

export function LoadoutSkeleton({ label, chrome = true }: { label?: string; chrome?: boolean }) {
  return (
    <PageSkeleton label={label} className="space-y-4">
      {chrome ? (
        <div className="flex items-center gap-3">
          <Bone className="h-9 w-9" />
          <div className="flex-1 space-y-2">
            <Bone className="h-5 w-48" />
            <Bone className="h-3 w-32" />
          </div>
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Bones count={4} className="h-48" />
      </div>
    </PageSkeleton>
  );
}

export function BuilderSkeleton({ label }: { label?: string }) {
  return (
    <PageSkeleton label={label} className="space-y-4">
      <Bone className="h-72 w-full" />
      <div className="flex items-center justify-between gap-3">
        <Bone className="h-10 w-64" />
        <Bone className="h-10 w-28" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Bones count={8} className="h-24" />
      </div>
    </PageSkeleton>
  );
}

function CardSkeleton() {
  return (
    <PageSkeleton className="mx-auto mt-16 max-w-md space-y-4">
      <Bone className="mx-auto h-8 w-56" />
      <Bone className="h-4 w-full" />
      <Bone className="h-4 w-4/5" />
      <Bone className="mx-auto h-10 w-32" />
    </PageSkeleton>
  );
}

export function ArmoryRouteSkeleton() {
  const { pathname } = useLocation();
  if (pathname === '/builder/builds') return <CatalogSkeleton />;
  if (pathname.startsWith('/builder/builds/')) return <EquipmentBuildsSkeleton />;
  if (pathname === '/builder/my-builds') return <MyBuildsSkeleton />;
  if (pathname === '/builder/favorites') return <FavoritesSkeleton />;
  if (pathname.startsWith('/builder/users/')) return <UserBuildsSkeleton />;
  if (pathname.startsWith('/builder/loadouts/')) return <LoadoutSkeleton />;
  if (pathname.startsWith('/builder/new/')) return <BuilderSkeleton />;
  if (/^\/builder\/[^/]+$/.test(pathname)) return <BuilderSkeleton />;
  if (pathname.startsWith('/sign-in') || pathname.startsWith('/sign-up') || pathname === '/legal') {
    return <CardSkeleton />;
  }
  return <CardSkeleton />;
}
