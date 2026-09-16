function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function renderInline(text: string): string {
  let html = escapeHtml(text);
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/\*(.+?)\*/g, "<em>$1</em>");
  html = html.replace(/`(.+?)`/g, '<code style="background:rgba(16,185,129,0.1);padding:1px 4px;border-radius:3px;font-family:monospace;font-size:0.9em">$1</code>');
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener" style="color:#10b981;text-decoration:underline">$1</a>');
  return html;
}

function isTableRow(line: string): boolean {
  const t = line.trim();
  return t.startsWith("|") && t.endsWith("|") && t.length > 1;
}

function isTableSeparator(line: string): boolean {
  const t = line.trim();
  if (!t.startsWith("|") || !t.endsWith("|")) return false;
  const cells = t.split("|").filter((c) => c.trim().length > 0);
  return cells.every((c) => /^:?-+:?$/.test(c.trim()));
}

function parseTableRow(line: string): string[] {
  return line.trim().split("|").map((c) => c.trim()).filter((c) => c.length > 0);
}

export function markdownToHtml(markdown: string): string {
  if (!markdown) return "";

  let text = markdown.replace(/<br\s*\/?>/gi, "\n");
  const lines = text.split("\n");
  const htmlParts: string[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (isTableRow(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = parseTableRow(line);
      i += 2;
      const dataRows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i])) {
        dataRows.push(parseTableRow(lines[i]));
        i++;
      }
      let tableHtml = '<table style="width:100%;border-collapse:collapse;margin:8px 0;font-size:12px">';
      tableHtml += "<thead><tr>";
      for (const cell of header) {
        tableHtml += `<th style="padding:6px 8px;border:1px solid rgba(16,185,129,0.2);background:rgba(16,185,129,0.08);color:#fff;text-align:left;font-weight:700">${renderInline(cell)}</th>`;
      }
      tableHtml += "</tr></thead><tbody>";
      dataRows.forEach((row, r) => {
        tableHtml += `<tr style="background:${r % 2 === 0 ? "rgba(255,255,255,0.02)" : "transparent"}">`;
        for (const cell of row) {
          tableHtml += `<td style="padding:6px 8px;border:1px solid rgba(16,185,129,0.1);color:inherit;text-align:left;vertical-align:top">${renderInline(cell)}</td>`;
        }
        tableHtml += "</tr>";
      });
      tableHtml += "</tbody></table>";
      htmlParts.push(tableHtml);
      continue;
    }

    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      htmlParts.push(`<pre style="background:rgba(0,0,0,0.4);border:1px solid rgba(16,185,129,0.15);border-radius:8px;padding:10px;margin:6px 0;overflow-x:auto"><code style="font-family:monospace;font-size:12px;color:#10b981;white-space:pre">${escapeHtml(codeLines.join("\n"))}</code></pre>`);
      continue;
    }

    if (/^-{3,}\s*$/.test(trimmed) || /^\*{3,}\s*$/.test(trimmed)) {
      htmlParts.push('<hr style="border:none;border-top:1px solid rgba(16,185,129,0.15);margin:10px 0" />');
      i++;
      continue;
    }

    const headerMatch = trimmed.match(/^(#{1,6})\s+(.+)/);
    if (headerMatch) {
      const level = headerMatch[1].length;
      const sizes = ["20px", "18px", "16px", "15px", "14px", "13px"];
      htmlParts.push(`<h${level} style="font-size:${sizes[level - 1]};font-weight:700;color:#fff;margin:10px 0 4px">${renderInline(headerMatch[2])}</h${level}>`);
      i++;
      continue;
    }

    const unorderedMatch = trimmed.match(/^[-*•]\s+(.+)/);
    const orderedMatch = trimmed.match(/^\d+\.\s+(.+)/);
    if (unorderedMatch || orderedMatch) {
      const ordered = !!orderedMatch;
      const items: string[] = [];
      while (i < lines.length) {
        const tl = lines[i].trim();
        const um = tl.match(/^[-*•]\s+(.+)/);
        const om = tl.match(/^\d+\.\s+(.+)/);
        if (ordered ? om : um) {
          items.push(ordered ? om![1] : um![1]);
          i++;
        } else if (tl === "" && i + 1 < lines.length) {
          const nextTl = lines[i + 1].trim();
          const nextUm = nextTl.match(/^[-*•]\s+(.+)/);
          const nextOm = nextTl.match(/^\d+\.\s+(.+)/);
          if (ordered ? nextOm : nextUm) { i++; } else { break; }
        } else { break; }
      }
      const tag = ordered ? "ol" : "ul";
      const style = ordered
        ? "margin:4px 0;padding-left:20px"
        : "margin:4px 0;padding-left:20px;list-style:none";
      let listHtml = `<${tag} style="${style}">`;
      items.forEach((item) => {
        if (ordered) {
          listHtml += `<li style="margin-bottom:3px">${renderInline(item)}</li>`;
        } else {
          listHtml += `<li style="margin-bottom:3px;list-style:none;padding-left:14px;position:relative"><span style="position:absolute;left:0;color:#10b981">•</span>${renderInline(item)}</li>`;
        }
      });
      listHtml += `</${tag}>`;
      htmlParts.push(listHtml);
      continue;
    }

    if (trimmed.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        quoteLines.push(lines[i].trim().slice(2));
        i++;
      }
      htmlParts.push(`<blockquote style="border-left:3px solid rgba(16,185,129,0.4);padding-left:10px;margin:6px 0;color:rgba(209,250,229,0.7);font-style:italic">${renderInline(quoteLines.join(" "))}</blockquote>`);
      continue;
    }

    if (trimmed) {
      htmlParts.push(`<p style="margin:0 0 4px 0">${renderInline(line)}</p>`);
    }
    i++;
  }

  return htmlParts.join("");
}