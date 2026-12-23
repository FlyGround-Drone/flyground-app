import { PageSkeleton } from "../components/page-skeleton";

export default function Loading() {
  return (
    <div className="home-shell">
      <div className="site-header header-placeholder" aria-hidden="true">
        <span className="skeleton" />
        <span className="skeleton" />
        <span className="skeleton" />
      </div>
      <main className="library-main">
        <div className="skeleton heading-placeholder" />
        <PageSkeleton />
      </main>
    </div>
  );
}
