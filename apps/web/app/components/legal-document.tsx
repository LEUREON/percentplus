import type { ReactNode } from "react";

// A deliberately small, non-HTML renderer for the repository-owned legal draft.
// Markdown is never inserted as raw HTML, and links allow only HTTPS and local paths.
function inline(text: string): ReactNode[] {
  return text
    .split(/(\[[^\]]+\]\(https:\/\/[^\s)]+\)|`[^`]+`|\*\*[^*]+\*\*)/g)
    .map((part, index) => {
      const link = /^\[([^\]]+)\]\((https:\/\/[^\s)]+)\)$/.exec(part);
      if (link)
        return (
          <a href={link[2]} key={index} rel="noreferrer" target="_blank">
            {link[1]}
          </a>
        );
      if (part.startsWith("`") && part.endsWith("`"))
        return <code key={index}>{part.slice(1, -1)}</code>;
      if (part.startsWith("**") && part.endsWith("**"))
        return <strong key={index}>{part.slice(2, -2)}</strong>;
      return part;
    });
}

export function LegalDocument({ markdown }: { markdown: string }) {
  const blocks = markdown.trim().split(/\n\s*\n/);
  return (
    <div className="legal-document">
      {blocks.map((block, index) => {
        if (block.startsWith("# ")) return null; // Page supplies the single h1.
        if (block.startsWith("## "))
          return (
            <h2 key={index} id={`section-${index}`}>
              {inline(block.slice(3))}
            </h2>
          );
        if (block.startsWith("> "))
          return (
            <aside className="legal-draft-note" key={index}>
              {inline(block.replace(/^> ?/gm, ""))}
            </aside>
          );
        if (block.startsWith("|")) {
          const rows = block
            .split("\n")
            .filter((row) => !/^\|[\s:|-]+\|$/.test(row))
            .map((row) =>
              row
                .split("|")
                .slice(1, -1)
                .map((cell) => cell.trim())
            );
          return (
            <div
              className="legal-table"
              key={index}
              role="region"
              aria-label="Таблица обработки данных"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    {rows[0]?.map((cell, i) => (
                      <th key={i} scope="col">
                        {inline(cell)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(1).map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => (
                        <td key={j}>{inline(cell)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (block.startsWith("- "))
          return (
            <ul key={index}>
              {block.split("\n").map((line, i) => (
                <li key={i}>{inline(line.replace(/^- /, ""))}</li>
              ))}
            </ul>
          );
        return <p key={index}>{inline(block)}</p>;
      })}
    </div>
  );
}
