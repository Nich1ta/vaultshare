const folders = [
  { name: "Uni", count: "8 files" },
  { name: "Finance", count: "1 file" },
  { name: "ID", count: "2 files" },
];

const files = [
  { name: "Syllabus.pdf", meta: "1.2 MB · 13 Dec", tag: "#study", expiring: "Expires in 30d" },
  { name: "Bills.pdf", meta: "340 KB · 23 Nov", tag: "#home" },
  { name: "Receipt.pdf", meta: "2 MB · 10 Nov", tag: "#finance" },
];

export default function Vault() {
  return (
    <>
      <h2>My files</h2>

      <h3>Folders 📁</h3>
      <div className="grid">
        {folders.map((folder) => (
          <div className="card folder" key={folder.name}>
            <p className="card-title">{folder.name}</p>
            <p className="card-meta">{folder.count}</p>
          </div>
        ))}
      </div>

      <h3>Files 📄</h3>
      <div className="grid">
        {files.map((file) => (
          <div className="card file" key={file.name}>
            <p className="card-title">{file.name}</p>
            <p className="card-meta">{file.meta}</p>
            <span className="tag">{file.tag}</span>
            {file.expiring && <span className="badge expiring">{file.expiring}</span>}
          </div>
        ))}
      </div>
    </>
  );
}
