import { Bone, Bones, PageSkeleton } from '@dark-avian-labs/ui';
import { useLocation } from 'react-router';

function EntryRows({ count }: { count: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-3 py-1">
          <Bone className="h-4 min-w-0 flex-1" />
          <Bone className="h-4 w-16" />
        </div>
      ))}
    </div>
  );
}

export function HomeSkeleton({ label }: { label?: string }) {
  return (
    <PageSkeleton label={label} className="flex flex-col gap-6 py-4">
      <div className="space-y-2">
        <Bone className="h-4 w-16" />
        <Bones count={3} className="h-12 w-full" />
      </div>
      <div className="space-y-3 p-1">
        <Bone className="h-5 w-32" />
        <Bone className="h-10 w-full" />
        <Bone className="h-10 w-full" />
        <Bone className="h-10 w-36" />
      </div>
    </PageSkeleton>
  );
}

export function PlanSkeleton({ label }: { label?: string }) {
  return (
    <PageSkeleton label={label} className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <Bone className="h-8 w-48" />
        <Bone className="h-10 w-40" />
      </div>
      <div className="space-y-2 py-2">
        <Bone className="h-4 w-12" />
        <Bone className="h-12 w-40" />
        <Bone className="h-4 w-56" />
      </div>
      <Bone className="h-4 w-28" />
      <EntryRows count={3} />
      <Bone className="mt-2 h-4 w-32" />
      <EntryRows count={4} />
    </PageSkeleton>
  );
}

export function InviteSkeleton({ label }: { label?: string }) {
  return (
    <PageSkeleton label={label} className="mx-auto mt-8 max-w-md space-y-4">
      <Bone className="h-7 w-48" />
      <Bone className="h-4 w-full" />
      <Bone className="h-4 w-2/3" />
      <Bone className="h-10 w-28" />
    </PageSkeleton>
  );
}

function CardSkeleton() {
  return (
    <PageSkeleton className="mx-auto mt-16 max-w-md space-y-4">
      <Bone className="h-8 w-40" />
      <Bone className="h-4 w-full" />
      <Bone className="h-4 w-3/4" />
    </PageSkeleton>
  );
}

export function BudgetRouteSkeleton() {
  const { pathname } = useLocation();
  if (pathname === '/') return <HomeSkeleton />;
  if (pathname.startsWith('/plan/')) return <PlanSkeleton />;
  if (pathname.startsWith('/invite/')) return <InviteSkeleton />;
  return <CardSkeleton />;
}
