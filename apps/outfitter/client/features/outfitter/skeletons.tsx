import { Bone, Bones, PageSkeleton } from '@dark-avian-labs/ui';
import { useLocation } from 'react-router';

export function OutfitterSkeleton({ label, chrome = true }: { label?: string; chrome?: boolean }) {
  return (
    <PageSkeleton label={label} className="space-y-4">
      {chrome ? (
        <div className="flex flex-wrap items-center gap-2">
          <Bones count={5} className="h-9 w-24" />
          <Bone className="ml-auto h-9 w-28" />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Bones count={6} className="h-8 w-8 rounded-full" />
        <Bones count={4} className="h-10 w-36" />
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(7.25rem,1fr))] gap-x-3 gap-y-5">
        {Array.from({ length: 16 }, (_, index) => (
          <div key={index} className="flex flex-col items-center gap-1">
            <Bone className="h-[5.5rem] w-[5.5rem]" />
            <Bone className="h-3 w-16" />
            <Bone className="h-3 w-12" />
          </div>
        ))}
      </div>
    </PageSkeleton>
  );
}

export function OutfitterRouteSkeleton() {
  const { pathname } = useLocation();
  if (pathname === '/') return <OutfitterSkeleton />;
  return (
    <PageSkeleton className="space-y-3 py-6">
      <Bone className="h-8 w-40" />
      <Bone className="h-4 w-full max-w-lg" />
      <Bone className="h-4 w-2/3 max-w-md" />
    </PageSkeleton>
  );
}
