import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.js";

export default function RequireAuth() {
  const { session } = useAuth();
  const location = useLocation();

  if (!session) {
    const from = { pathname: location.pathname, search: location.search, state: location.state };
    return <Navigate to="/login" replace state={{ from }} />;
  }
  return <Outlet />;
}
