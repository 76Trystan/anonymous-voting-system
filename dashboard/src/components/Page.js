const Page = ({ badge, notice, children }) => (
  <div className="page">
    <header className="topbar">
      <span className="topbar-logo">Anonymous Voting</span>
      <span className="topbar-spacer" />
      {badge && <span className="topbar-badge">{badge}</span>}
    </header>
    {notice && (
      <div className={`notice notice-${notice.type}`} role="status">
        {notice.text}
      </div>
    )}
    <main className="main">{children}</main>
  </div>
);

export default Page;
