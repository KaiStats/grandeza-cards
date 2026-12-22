import Link from 'next/link';

// Shared bar for signed-in screens. Pages bring their own <main> (the Studio preview renders a full card).
export default function DashboardLayout({ children }: LayoutProps<'/dashboard'>) {
  return (
    <>
      <header className="dash-bar">
        <span className="wordmark">Grandeza Cards</span>
        <nav aria-label="Dashboard">
          <Link href="/dashboard/studio">Studio</Link>
          <Link href="/dashboard/analytics">Analytics</Link>
          <Link href="/dashboard/leads">Leads</Link>
          <Link href="/dashboard/team">Team</Link>
          <Link href="/dashboard/settings">Settings</Link>
        </nav>
        <form action="/auth/signout" method="post"><button className="text-btn">Sign out</button></form>
      </header>
      {children}
    </>
  );
}
