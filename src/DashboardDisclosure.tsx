import type {ReactNode} from 'react';

export default function DashboardDisclosure({label, children, open = false}: {
  label: string;
  children: ReactNode;
  open?: boolean;
}) {
  return <details className="dashboard-disclosure" open={open || undefined}>
    <summary>{label}</summary>
    {children}
  </details>;
}
