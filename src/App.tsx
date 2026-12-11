import { useEffect } from "react";
import { AppProvider, useApp } from "./store";
import { DbErrorListener, ToastProvider } from "./components/UI";
import { FiestaStripe } from "./components/Fiesta";
import InstallApp from "./components/InstallApp";
import PasswordRecovery from "./components/PasswordRecovery";
import ClientApp from "./views/ClientApp";
import AdminApp from "./views/AdminApp";
import KitchenApp from "./views/KitchenApp";
import MeseroApp from "./views/MeseroApp";
import DeliveryApp from "./views/DeliveryApp";
import SuperAdminApp from "./views/SuperAdminApp";
import StaffLogin from "./views/StaffLogin";
import { dataMode } from "./db/client";

function LoadingScreen() {
  return (
    <div className="app-loading" role="status" aria-live="polite">
      <div className="app-loading__spinner" aria-hidden="true" />
      <p>Cargando DomiTacos…</p>
    </div>
  );
}

function RoleRouter() {
  const { state, ready, staffSession } = useApp();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [state.role]);

  useEffect(() => {
    document.documentElement.dataset.theme = state.theme;
    const themeColor = document.querySelector('meta[name="theme-color"]');
    themeColor?.setAttribute("content", state.theme === "dark" ? "#1A1F1B" : "#C74732");
  }, [state.theme]);

  if (dataMode === "supabase" && !ready) {
    return <LoadingScreen />;
  }

  // En producción el personal debe iniciar sesión antes de ver datos sensibles.
  if (dataMode === "supabase" && state.role !== "client" && !staffSession) {
    return <StaffLogin />;
  }

  switch (state.role) {
    case "admin":
      return <AdminApp />;
    case "kitchen":
      return <KitchenApp />;
    case "mesero":
      return <MeseroApp />;
    case "delivery":
      return <DeliveryApp />;
    case "superadmin":
      return <SuperAdminApp />;
    default:
      return <ClientApp />;
  }
}

export default function App() {
  return (
    <AppProvider>
      <ToastProvider>
        <DbErrorListener />
        <FiestaStripe />
        <RoleRouter />
        <PasswordRecovery />
        <InstallApp />
      </ToastProvider>
    </AppProvider>
  );
}
