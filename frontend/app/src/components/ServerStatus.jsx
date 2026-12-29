import { useEffect, useState } from "react";
import { api } from "../api.js";

export default function ServerStatus() {
  const [online, setOnline] = useState(null);

  useEffect(() => {
    api("/health")
      .then(() => setOnline(true))
      .catch(() => setOnline(false));
  }, []);

  if (online === null) return <p className="server-status">Checking the server…</p>;
  return (
    <p className={`server-status ${online ? "online" : ""}`}>
      {online ? "● Server online" : "● Server offline: start VaultShare again, then reload the page"}
    </p>
  );
}
