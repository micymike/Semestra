import React from "react";
import { View, Text, StyleSheet, Linking, Platform, ScrollView } from "react-native";
import { useTheme } from "@/contexts/theme-context";

interface MarkdownTextProps {
  text: string;
  fontSize?: number;
  color?: string;
  lineHeight?: number;
  fontWeight?: "normal" | "bold" | "100" | "200" | "300" | "400" | "500" | "600" | "700" | "800" | "900";
  style?: any;
  /** Custom families (e.g. Roboto). When set, weight comes from the family
      itself — iOS drops custom fonts if fontWeight is also specified. */
  fontFamily?: string;
  boldFontFamily?: string;
  /** NotebookLM-style citation tap (see math-markdown.types). */
  onCitePress?: (n: number) => void;
}

interface MarkdownFont {
  body?: string;
  bold?: string;
}

function mdFont(fam: MarkdownFont | undefined, bold: boolean, weight?: MarkdownTextProps["fontWeight"]): any {
  const family = bold ? fam?.bold ?? fam?.body : fam?.body ?? fam?.bold;
  if (family) return { fontFamily: family };
  if (bold) return { fontWeight: "700" };
  return weight !== undefined ? { fontWeight: weight } : {};
}

type Block =
  | { type: "text"; lines: string[] }
  | { type: "header"; level: number; text: string }
  | { type: "table"; rows: string[][] }
  | { type: "code"; lines: string[] }
  | { type: "hr" }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "quote"; lines: string[] };

export type { Block };

function isTableStart(line: string): boolean {
  return line.trim().startsWith("|");
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|")) return false;
  const cells = trimmed.slice(1).split("|").map((c) => c.trim()).filter((c) => c.length > 0);
  if (cells.length === 0) return false;
  return cells.every((c) => /^:?-+:?$/.test(c));
}

function parseTableRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((c) => c.trim().replace(/\n\s*\n+/g, "\n"));
}

export function parseBlocks(text: string): Block[] {
  const lines = text.split("\n");
  const blocks: Block[] = [];
  let current: string[] = [];

  const flushText = () => {
    if (current.length) {
      const joined = current.join("\n").trim();
      if (joined) blocks.push({ type: "text", lines: current });
      current = [];
    }
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Table detection: current line is a table row, next line is a separator
    if (isTableStart(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      flushText();
      const rows: string[][] = [parseTableRow(line)];
      i += 2; // skip header + separator

      // Body: rows may be malformed — cell content can spill over multiple
      // physical lines (and even miss a trailing pipe). A row stays open until
      // we see a line ending with "|"; lines starting with "|" begin a new row.
      const numCols = rows[0].length;
      let pending: string[] = [];
      const closePending = () => {
        if (pending.length) {
          rows.push(parseTableRow(pending.join("\n")));
          pending = [];
        }
      };
      while (i < lines.length) {
        const t = lines[i].trim();
        if (t.length === 0) {
          let k = i + 1;
          while (k < lines.length && lines[k].trim().length === 0) k++;
          if (k < lines.length && isTableStart(lines[k])) {
            closePending(); // blank line separates rows
            i++;
            continue;
          }
          if (pending.length && parseTableRow(pending.join("\n")).length < numCols) {
            pending.push(""); // blank line inside a still-open cell
            i++;
            continue;
          }
          closePending();
          break;
        }
        if (isTableStart(t)) {
          closePending(); // previous row was missing its trailing pipe
          pending.push(lines[i]);
          i++;
          if (t.endsWith("|")) closePending();
          continue;
        }
        if (pending.length) {
          // Continuation of an open row (multi-line cell content)
          pending.push(lines[i]);
          i++;
          continue;
        }
        break; // not table content
      }
      closePending();
      blocks.push({ type: "table", rows });
      continue;
    }

    // Code block
    if (trimmed.startsWith("```")) {
      flushText();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      blocks.push({ type: "code", lines: codeLines });
      continue;
    }

    // Horizontal rule (only if line is just dashes, not part of a table)
    if (/^-{3,}\s*$/.test(trimmed) || /^\*{3,}\s*$/.test(trimmed) || /^_{3,}\s*$/.test(trimmed)) {
      flushText();
      blocks.push({ type: "hr" });
      i++;
      continue;
    }

    // Header
    const headerMatch = trimmed.match(/^(#{1,6})\s+(.+)/);
    if (headerMatch) {
      flushText();
      blocks.push({ type: "header", level: headerMatch[1].length, text: headerMatch[2] });
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith("> ")) {
      flushText();
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        quoteLines.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push({ type: "quote", lines: quoteLines });
      continue;
    }

    // List detection
    const unorderedMatch = trimmed.match(/^[-*•]\s+(.+)/);
    const orderedMatch = trimmed.match(/^\d+\.\s+(.+)/);
    if (unorderedMatch || orderedMatch) {
      flushText();
      const ordered = !!orderedMatch;
      const items: string[] = [];
      while (i < lines.length) {
        const tl = lines[i].trim();
        const um = tl.match(/^[-*•]\s+(.+)/);
        const om = tl.match(/^\d+\.\s+(.+)/);
        if (ordered ? om : um) {
          items.push((ordered ? om![1] : um![1]));
          i++;
        } else if (tl === "" && i + 1 < lines.length) {
          const nextTl = lines[i + 1].trim();
          const nextUm = nextTl.match(/^[-*•]\s+(.+)/);
          const nextOm = nextTl.match(/^\d+\.\s+(.+)/);
          if (ordered ? nextOm : nextUm) {
            i++;
          } else {
            break;
          }
        } else {
          break;
        }
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }

    current.push(line);
    i++;
  }

  flushText();
  return blocks;
}

function renderInline(text: string, baseColor: string, baseFontSize: number, fam?: MarkdownFont, onCite?: (n: number) => void): React.ReactNode[] {
  // Bare [N] is a source citation (NotebookLM-style) — but NOT [label](url),
  // which the link branch below owns. Negative lookahead keeps them apart.
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|\[\d{1,2}\](?!\())/g);
  return tokens.filter((t) => t.length > 0).map((token, i) => {
    const citeMatch = token.match(/^\[(\d{1,2})\]$/);
    if (citeMatch && onCite) {
      const n = parseInt(citeMatch[1], 10);
      return (
        <Text
          key={i}
          onPress={() => onCite(n)}
          accessibilityRole="button"
          accessibilityLabel={`Source ${n}`}
          style={[{
            color: '#0F766E',
            fontSize: baseFontSize - 3,
            fontWeight: '800',
            borderWidth: 1,
            borderColor: '#0F766E',
            backgroundColor: 'rgba(20,184,166,0.10)',
            borderRadius: 9,
            paddingHorizontal: 5,
            overflow: 'hidden',
          }, mdFont(fam, false)]}
        >
          {n}
        </Text>
      );
    }
    if (token.startsWith("**") && token.endsWith("**")) {
      return (
        <Text key={i} style={mdFont(fam, true)}>
          {token.slice(2, -2)}
        </Text>
      );
    }
    if (token.startsWith("`") && token.endsWith("`")) {
      return (
        <Text
          key={i}
          style={{
            fontFamily: Platform.OS === "web" ? "'Courier New', monospace" : "monospace",
            backgroundColor: "rgba(20,184,166,0.08)",
            paddingHorizontal: 3,
            borderRadius: 3,
            fontSize: baseFontSize - 1,
          }}
        >
          {token.slice(1, -1)}
        </Text>
      );
    }
    if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      return (
        <Text key={i} style={[{ fontStyle: "italic" }, mdFont(fam, false)]}>
          {token.slice(1, -1)}
        </Text>
      );
    }
    const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      return (
        <Text
          key={i}
          style={[{ color: "#14B8A6", textDecorationLine: "underline" }, mdFont(fam, false)]}
          onPress={() => Linking.openURL(linkMatch[2]).catch(() => {})}
        >
          {linkMatch[1]}
        </Text>
      );
    }
    return <Text key={i} style={mdFont(fam, false)}>{token}</Text>;
  });
}

function renderTableCell(text: string, color: string, fontSize: number, fam?: MarkdownFont, bold = false, onCite?: (n: number) => void): React.ReactNode {
  const lines = text.split("\n");
  return (
    <>
      {lines.map((line, i) => (
        <Text key={i} style={[{ color }, mdFont(fam, bold)]}>
          {renderInline(line, color, fontSize, fam, onCite)}
          {i < lines.length - 1 ? "\n" : ""}
        </Text>
      ))}
    </>
  );
}

export function MarkdownText({
  text,
  fontSize = 13.5,
  color: incomingColor,
  lineHeight = 21,
  fontWeight = "400",
  style,
  fontFamily,
  boldFontFamily,
  onCitePress,
}: MarkdownTextProps) {
  const { palette } = useTheme();
  // Explicit color wins (e.g. white on teal user bubbles); otherwise follow
  // the theme so AI content is readable in dark mode.
  const color = incomingColor ?? palette.text;
  const muted = palette.muted;
  const acc = palette.primaryDark;
  const tintBorder = palette.tintBorder;
  const card = palette.card;
  const border = palette.border;
  const fam: MarkdownFont = { body: fontFamily, bold: boldFontFamily };
  if (!text) return <Text style={[{ fontSize, color, lineHeight, ...mdFont(fam, false, fontWeight) }, style]}>{text}</Text>;

  const processed = text.replace(/<br\s*\/?>/gi, "\n");
  const blocks = parseBlocks(processed);

  // Running numbers for ordered lists: the model often writes "1." for every
  // item and puts a description paragraph between items, which splits one
  // logical list into several single-item blocks. Without this, every item
  // renders as "1.". Text paragraphs don't break the chain; headers, rules,
  // code, tables and quotes do.
  const listStarts: number[] = new Array(blocks.length).fill(0);
  {
    let n = 0;
    for (let b = 0; b < blocks.length; b++) {
      const t = blocks[b].type;
      if (t === "list" && (blocks[b] as { ordered: boolean }).ordered) {
        listStarts[b] = n + 1;
        n += (blocks[b] as { items: string[] }).items.length;
      } else if (t === "text") {
        // description paragraph between items — keep counting
      } else {
        n = 0;
      }
    }
  }

  return (
    <View style={style}>
      {blocks.map((block, i) => {
        switch (block.type) {
          case "header": {
            const headerFontSize = fontSize + (7 - block.level) * 1.5;
            return (
              <Text
                key={i}
                style={{
                  fontSize: headerFontSize,
                  ...mdFont(fam, true),
                  color,
                  marginTop: i > 0 ? 10 : 0,
                  marginBottom: 4,
                  lineHeight: headerFontSize * 1.3,
                }}
              >
                {renderInline(block.text, color, headerFontSize, fam, onCitePress)}
              </Text>
            );
          }

          case "hr":
            return (
              <View
                key={i}
                style={{
                  height: 1,
                  backgroundColor: "rgba(20,184,166,0.15)",
                  marginVertical: 10,
                }}
              />
            );

          case "code":
            return (
              <View
                key={i}
                style={{
                  backgroundColor: card,
                  borderWidth: 1,
                  borderColor: tintBorder,
                  borderRadius: 8,
                  padding: 10,
                  marginVertical: 6,
                }}
              >
                {block.lines.map((line, j) => (
                  <Text
                    key={j}
                    style={{
                      fontFamily: Platform.OS === "web" ? "'Courier New', monospace" : "monospace",
                      fontSize: fontSize - 1,
                      color: acc,
                      lineHeight: lineHeight - 2,
                    }}
                  >
                    {line || " "}
                  </Text>
                ))}
              </View>
            );

          case "quote":
            return (
              <View
                key={i}
                style={{
                  borderLeftWidth: 3,
                  borderLeftColor: tintBorder,
                  paddingLeft: 10,
                  marginVertical: 6,
                }}
              >
                {block.lines.map((line, j) => (
                  <Text key={j} style={[{ fontSize, color: acc, lineHeight, fontStyle: "italic" }, mdFont(fam, false)]}>
                    {renderInline(line, muted, fontSize, fam, onCitePress)}
                  </Text>
                ))}
              </View>
            );

          case "list":
            return (
              <View key={i} style={{ marginVertical: 4 }}>
                {block.items.map((item, j) => (
                  <View key={j} style={{ flexDirection: "row", marginBottom: 3 }}>
                    <Text style={{ fontSize, color: acc, lineHeight, marginRight: 6, fontWeight: "600" }}>
                      {block.ordered ? `${listStarts[i] + j}.` : "•"}
                    </Text>
                    <Text style={[{ fontSize, color, lineHeight, flex: 1 }, mdFont(fam, false)]}>
                      {renderInline(item, color, fontSize, fam, onCitePress)}
                    </Text>
                  </View>
                ))}
              </View>
            );

          case "table": {
            const headerRow = block.rows[0];
            const numCols = Math.max(1, headerRow.length);
            // Content-proportional column widths (capped) so headers/cells don't
            // collapse into a squashed strip; long content wraps, wide tables scroll
            const charW = Math.max(4, (fontSize - 1) * 0.55);
            const colWidths: number[] = [];
            block.rows.forEach((row) => {
              row.forEach((cell, c) => {
                cell.split("\n").forEach((l) => {
                  colWidths[c] = Math.max(colWidths[c] || 0, l.length);
                });
              });
            });
            for (let c = 0; c < numCols; c++) {
              colWidths[c] = Math.min(260, Math.max(64, Math.ceil((colWidths[c] || 8) * charW) + 18));
            }
            const cellStyle = { padding: 8 };
            const colStyle = (c: number) => ({ ...cellStyle, width: colWidths[Math.min(c, colWidths.length - 1)] });
            const padRow = (row: string[]) =>
              Array.from({ length: numCols }, (_, c) => row[c] ?? "");
            return (
              <ScrollView
                key={i}
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginVertical: 8 }}
              >
                <View
                  style={{
                    borderWidth: 1,
                    borderColor: tintBorder,
                    borderRadius: 8,
                    overflow: "hidden",
                  }}
                >
                  {/* Header */}
                  <View style={{ flexDirection: "row", backgroundColor: palette.primarySoft }}>
                    {padRow(headerRow).map((cell, j) => (
                      <View
                        key={j}
                        style={{
                          ...colStyle(j),
                          borderRightWidth: j < numCols - 1 ? 1 : 0,
                          borderRightColor: tintBorder,
                        }}
                      >
                        <Text style={[{ fontSize: fontSize - 1, color }, mdFont(fam, true)]}>
                          {renderTableCell(cell, color, fontSize - 1, fam, true, onCitePress)}
                        </Text>
                      </View>
                    ))}
                  </View>
                  {/* Data rows */}
                  {block.rows.slice(1).map((row, r) => (
                    <View
                      key={r}
                      style={{
                        flexDirection: "row",
                        backgroundColor: r % 2 === 0 ? border : "transparent",
                        borderTopWidth: 1,
                        borderTopColor: tintBorder,
                      }}
                    >
                      {padRow(row).map((cell, j) => (
                        <View
                          key={j}
                          style={{
                            ...colStyle(j),
                            borderRightWidth: j < numCols - 1 ? 1 : 0,
                            borderRightColor: tintBorder,
                          }}
                        >
                          <Text style={[{ fontSize: fontSize - 1, color, lineHeight: lineHeight - 3 }, mdFont(fam, false)]}>
                            {renderTableCell(cell, color, fontSize - 1, fam, false, onCitePress)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ))}
                </View>
              </ScrollView>
            );
          }

          case "text":
          default: {
            const text = block.lines.join("\n").trim();
            if (!text) return null;
            return (
              <Text key={i} style={[{ fontSize, color, lineHeight, marginBottom: 4 }, mdFont(fam, false, fontWeight)]}>
                {renderInline(text, color, fontSize, fam, onCitePress)}
              </Text>
            );
          }
        }
      })}
    </View>
  );
}
