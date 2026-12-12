import Shell from '@/components/Shell';
import AuthGuard from '@/components/AuthGuard';

// App shell: white rounded content card inside the navy gradient frame.
// Used for every authenticated app page (assets, gifts, clubs, campaigns, admin, claim…).
// AuthGuard blocks the dashboard unless a real (SIWE) session exists; login/claim stay public.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="frame">
      <div className="shell">
        <AuthGuard>
          <Shell>{children}</Shell>
        </AuthGuard>
      </div>
    </div>
  );
}
