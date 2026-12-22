const TAIL_LENGTH = 4;

function splitName(name) {
  const dot = name.lastIndexOf(".");
  const extension = dot > 0 && name.length - dot <= 6 ? name.length - dot : 0;
  const cut = Math.max(name.length - extension - TAIL_LENGTH, 0);
  return [name.slice(0, cut), name.slice(cut)];
}

export default function FileName({ as: Tag = "span", className, name }) {
  const [start, end] = splitName(name);

  function updateTitle(event) {
    const element = event.currentTarget.querySelector(".file-name-start");
    event.currentTarget.title = element.scrollWidth > element.clientWidth ? name : "";
  }

  return (
    <Tag className={`file-name ${className}`} onMouseEnter={updateTitle}>
      <span className="visually-hidden">{name}</span>
      <span className="file-name-start" aria-hidden="true">
        {start}
      </span>
      <span className="file-name-end" aria-hidden="true">
        {end}
      </span>
    </Tag>
  );
}
