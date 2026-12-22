function hueFor(id) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return hash;
}

export default function Avatar({ name, userId }) {
  return (
    <span
      className="avatar small"
      style={userId ? { background: `hsl(${hueFor(userId)} 45% 32%)` } : undefined}
      aria-hidden="true"
    >
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
