const members = [
  { name: "Nichita", role: "Owner" },
  { name: "Davide", role: "Admin" },
  { name: "Gaia", role: "Member" },
  { name: "Jacopo", role: "Read-only" },
];

const files = [
  { name: "FCA_notes.pdf", meta: "Uploaded by Davide · 17 Nov", tag: "#exam" },
  { name: "Cyber_notes.pdf", meta: "Uploaded by Gaia · 18 Nov", tag: "#exam" },
  { name: "Free GTA VI.zip", meta: "Uploaded by Nichita · 19 Nov", tag: "#games" },
];

const activity = [
  { who: "Nichita", what: "uploaded Free GTA VI.zip", when: "1 hour ago" },
  { who: "Gaia", what: "uploaded Cyber_notes.pdf", when: "Yesterday" },
  { who: "Davide", what: "uploaded FCA_notes.pdf", when: "2 days ago" },
  { who: "Nichita", what: "changed Jacopo's role to Read-only", when: "5 days ago" },
  { who: "Sebastiano", what: "was removed from the group. The group key was rotated.", when: "1 week ago" },
  { who: "Nichita", what: "created the group", when: "2 Nov" },
];

export default function Group() {
  return (
    <>
      <div className="group-header">
        <div>
          <h2>Study group</h2>
          <p>4 members · created 2 Nov</p>
        </div>
        <button>+ Invite member</button>
      </div>

      <div className="group-layout">
        <section>
          <h3>Members</h3>
          <ul className="member-list">
            {members.map((member) => (
              <li key={member.name}>
                <span>{member.name}</span>
                <span className="role">{member.role}</span>
              </li>
            ))}
          </ul>

          <h3>Shared files</h3>
          <div className="grid">
            {files.map((file) => (
              <div className="card file" key={file.name}>
                <p className="card-title">{file.name}</p>
                <p className="card-meta">{file.meta}</p>
                <span className="tag">{file.tag}</span>
              </div>
            ))}
          </div>
        </section>

        <aside>
          <h3>Activity</h3>
          <ul className="activity">
            {activity.map((item, index) => (
              <li key={index}>
                <span>
                  <strong>{item.who}</strong> {item.what}
                </span>
                <span className="activity-time">{item.when}</span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </>
  );
}
