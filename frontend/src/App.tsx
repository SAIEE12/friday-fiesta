import { lazy, Suspense, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { apiFetch } from "./lib/api";
import { NotificationOverlay } from "./components/NotificationOverlay";
import { PollPage } from "./pages/PollPage";
import { AdminPinPage } from "./pages/AdminPinPage";
import { AdminDashboard } from "./pages/AdminDashboard";

const SnackCatchPage = lazy(() => import("./pages/SnackCatchPage"));
const FunFridayPage = lazy(() => import("./pages/FunFridayPage"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 5000,
    },
  },
});

function AdminRoute() {
  const [authedOverride, setAuthedOverride] = useState<boolean | null>(null);
  const { isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "me"],
    queryFn: () => apiFetch<{ authenticated: boolean }>("/api/admin/me"),
    retry: false,
  });

  const isAuthed = authedOverride !== null ? authedOverride : !isError && !isLoading;

  if (isLoading && authedOverride === null) {
    return (
      <div className="min-h-screen bg-ink text-cream flex items-center justify-center font-display-upper">
        LOADING...
      </div>
    );
  }

  if (!isAuthed) {
    return (
      <AdminPinPage
        onSuccess={() => {
          setAuthedOverride(true);
          refetch();
        }}
      />
    );
  }

  return (
    <AdminDashboard
      onLogout={async () => {
        await apiFetch("/api/admin/logout", { method: "POST" });
        setAuthedOverride(false);
      }}
    />
  );
}

function TitleSync() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = pathname.startsWith("/admin")
      ? "Fiesta. Admin"
      : "Fiesta. | Friday Snacks";
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <TitleSync />
        <NotificationOverlay />
        <Routes>
          <Route path="/" element={<PollPage />} />
          <Route
            path="/play"
            element={
              <Suspense
                fallback={
                  <div className="min-h-screen bg-ink text-cream flex items-center justify-center font-display-upper">
                    LOADING...
                  </div>
                }
              >
                <SnackCatchPage />
              </Suspense>
            }
          />
          <Route
            path="/fun-friday"
            element={
              <Suspense
                fallback={
                  <div className="min-h-screen bg-ink text-cream flex items-center justify-center font-display-upper">
                    LOADING...
                  </div>
                }
              >
                <FunFridayPage />
              </Suspense>
            }
          />
          <Route path="/admin" element={<AdminRoute />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
