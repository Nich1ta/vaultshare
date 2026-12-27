import { Navigate, Route, Routes } from "react-router-dom";
import AppLayout from "./components/AppLayout.jsx";
import RequireAuth from "./components/RequireAuth.jsx";
import Login from "./pages/Login.jsx";
import Signup from "./pages/Signup.jsx";
import Recover from "./pages/Recover.jsx";
import Activity from "./pages/Activity.jsx";
import Expiring from "./pages/Expiring.jsx";
import Favorites from "./pages/Favorites.jsx";
import Vault from "./pages/Vault.jsx";
import Group from "./pages/Group.jsx";
import NotFound from "./pages/NotFound.jsx";
import Settings from "./pages/Settings.jsx";
import AcceptInvite from "./pages/AcceptInvite.jsx";
import Invitations from "./pages/Invitations.jsx";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/vault" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/recover" element={<Recover />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route path="/vault" element={<Vault />} />
          <Route path="/groups/:groupId" element={<Group />} />
          <Route path="/favorites" element={<Favorites />} />
          <Route path="/expiring" element={<Expiring />} />
          <Route path="/activity" element={<Activity />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/invite/:inviteId" element={<AcceptInvite />} />
          <Route path="/invitations" element={<Invitations />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
