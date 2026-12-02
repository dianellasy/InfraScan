import App from "./App.tsx";
import { Sidebar } from "./components/Sidebar.tsx";
import { AuthGate } from "./auth/AuthGate.tsx";
import { IssueDetailPage } from "./issues/IssueDetailPage.tsx";
import { IssueMapPage } from "./issues/IssueMapPage.tsx";
import { ReviewQueuePage } from "./issues/ReviewQueuePage.tsx";
import { mapHref, useHashRoute } from "./routing.ts";
import { DetectionsPage } from "./detections/DetectionsPage.tsx";
import DetectionReview from "./pages/DetectionReview.tsx";
import Overview from "./pages/Overview.tsx";
import { AnalyticsPage } from "./analytics/AnalyticsPage.tsx";
import { AboutPage, LandingPage } from "./landing/LandingPage.tsx";
import "./App.css";
// Loaded last so the shared theme takes precedence over page styles.
import "./theme.css";

function SignedInRoutes() {
  const route = useHashRoute();

  return (
    // Shared layout for every signed-in page.
    <div className="workspace-layout">
      {/* Left navigation sidebar for all workspace pages. */}
      <Sidebar route={route.name} />

      {/* Main application content. Navigation and the account menu live in the sidebar. */}
      <main className="workspace-main">

        {/* Upload page. Keyed so a new submission, or returning to a job, starts fresh. */}
        {route.name === "upload" && (
          <App
            key={route.jobId ?? "new"}
            jobId={route.jobId}
          />
        )}

        {/* Existing routes remain unchanged. */}
        {route.name === "map" && (
          <IssueMapPage
            key={mapHref(route.bounds, route.issueId)}
            initialBounds={route.bounds}
            focusIssueId={route.issueId}
          />
        )}

        {route.name === "overview" && <Overview />}

        {route.name === "analytics" && <AnalyticsPage />}

        {route.name === "detections" && <DetectionsPage />}

        {route.name === "detection" && (
          <DetectionReview
            key={route.detectionId}
            detectionId={route.detectionId}
          />
        )}

        {route.name === "review" && <ReviewQueuePage />}

        {route.name === "issue" && (
          <IssueDetailPage key={route.issueId} issueId={route.issueId} />
        )}

        <footer>InfraScan · Road damage detection</footer>
      </main>
    </div>
  );
}

/** Public information is available before sign-in; workspace routes remain gated. */
export function AppRoutes() {
  const route = useHashRoute();
  if (route.name === "home") return <LandingPage />;
  if (route.name === "about") return <AboutPage />;
  return (
    <AuthGate>
      <SignedInRoutes />
    </AuthGate>
  );
}
