import { useEffect } from "react";
import { AppProvider, useApp } from "./store";
import { ToastProvider } from "./components/UI";
import { FiestaStripe } from "./components/Fiesta";
import InstallApp from "./components/InstallApp";
import ClientApp from "./views/ClientApp";
import AdminApp from "./views/AdminApp";
import KitchenApp from "./views/KitchenApp";
import MeseroApp from "./views/MeseroApp";
import DeliveryApp from "./views/DeliveryApp";
import SuperAdminApp from "./views/SuperAdminApp";

function RoleRouter() {
  const { state } = useApp();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [state.role]);

  useEffect(() => {
    document.documentElement.dataset.theme = state.theme;
    const themeColor = document.querySelector('meta[name="theme-color"]');
    themeColor?.setAttribute("content", state.theme === "dark" ? "#1A1F1B" : "#C74732");
  }, [state.theme]);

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
        <FiestaStripe />
        <RoleRouter />
        <InstallApp />
      </ToastProvider>
    </AppProvider>
  );
}
