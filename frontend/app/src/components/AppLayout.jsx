import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.js";

export default function AppLayout() {
  const { session, signOut } = useAuth();
  const navigate = useNavigate();

  function logout() {
    signOut();
    navigate("/login");
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <h1 className="logo">
          <Link to="/vault">VaultShare</Link>
        </h1>

        <nav>
          <NavLink to="/vault">My files</NavLink>
          <a href="#">Favorites</a>
          <a href="#">Expiring documents</a>
          <a href="#">Activity</a>

          <h2>Groups</h2>
          <NavLink to="/groups/demo">Study group</NavLink>
          <a href="#">Roommates</a>
          <a href="#">Family</a>
        </nav>

        <div className="storage">
          <p className="signed-in">Signed in as {session.user.name}</p>
          <p>1.2 GB of 10 GB used</p>
          <progress value="1.2" max="10" />
          <button className="logout" onClick={logout}>
            Log out
          </button>
        </div>
      </aside>

      <div className="content">
        <header className="topbar">
          <input type="search" placeholder="Search files..." aria-label="Search files" />
          <span className="badge">End-to-end encrypted</span>
          <button>+ Upload</button>
        </header>

        <main>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
