import React from "react";
import { View, Text, StyleSheet, Linking, Platform, ScrollView } from "react-native";

interface MarkdownTextProps {
  text: string;
  fontSize?: number;
  color?: string;
  lineHeight?: number;
  fontWeight?: "normal" | "bold" | "100" | "200" | "300" | "400" | "500" | "600" | "700" | "800" | "900";
  style?: any;
}

type Block =
  | { type: "text"; lines: string[] }
  | { type: "header"; level: number; text: string }
  | { type: "table"; rows: string[][] }
  | { type: "code"; lines: string[] }
  | { type: "hr" }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "quote"; lines: string[] };

function isTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.length > 1;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) return false;
  const cells = trimmed.split("|").filter((c) => c.trim().length > 0);
  return cells.every((c) => /^:?-+:?$/.test(c.trim()));
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .split("|")
    .map((c) => c.trim())
    .filter((c) => c.length > 0 || c === "");
}

function parseBlocks(text: string): Block[] {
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
    if (isTableRow(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      flushText();
      const rows: string[][] = [parseTableRow(line)];
      i += 2; // skip header + separator
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(parseTableRow(lines[i]));
        i++;
      }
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

function renderInline(text: string, baseColor: string, baseFontSize: number): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g);
  return tokens.filter((t) => t.length > 0).map((token, i) => {
    if (token.startsWith("**") && token.endsWith("**")) {
      return (
        <Text key={i} style={{ fontWeight: "700" }}>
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
            backgroundColor: "rgba(16,185,129,0.08)",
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
        <Text key={i} style={{ fontStyle: "italic" }}>
          {token.slice(1, -1)}
        </Text>
      );
    }
    const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      return (
        <Text
          key={i}
          style={{ color: "#10b981", textDecorationLine: "underline" }}
          onPress={() => Linking.openURL(linkMatch[2]).catch(() => {})}
        >
          {linkMatch[1]}
        </Text>
      );
    }
    return <Text key={i}>{token}</Text>;
  });
}

function renderTableCell(text: string, color: string, fontSize: number): React.ReactNode {
  const lines = text.split("\n");
  return (
    <>
      {lines.map((line, i) => (
        <Text key={i} style={{ color }}>
          {renderInline(line, color, fontSize)}
          {i < lines.length - 1 ? "\n" : ""}
        </Text>
      ))}
    </>
  );
}

export function MarkdownText({
  text,
  fontSize = 13.5,
  color = "#d1fae5",
  lineHeight = 21,
  fontWeight = "400",
  style,
}: MarkdownTextProps) {
  if (!text) return <Text style={[{ fontSize, color, lineHeight, fontWeight }, style]}>{text}</Text>;

  const processed = text.replace(/<br\s*\/?>/gi, "\n");
  const blocks = parseBlocks(processed);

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
                  fontWeight: "700",
                  color: "#ffffff",
                  marginTop: i > 0 ? 10 : 0,
                  marginBottom: 4,
                  lineHeight: headerFontSize * 1.3,
                }}
              >
                {renderInline(block.text, "#ffffff", headerFontSize)}
              </Text>
            );
          }

          case "hr":
            return (
              <View
                key={i}
                style={{
                  height: 1,
                  backgroundColor: "rgba(16,185,129,0.15)",
                  marginVertical: 10,
                }}
              />
            );

          case "code":
            return (
              <View
                key={i}
                style={{
                  backgroundColor: "rgba(0,0,0,0.4)",
                  borderWidth: 1,
                  borderColor: "rgba(16,185,129,0.15)",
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
                      color: "#10b981",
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
                  borderLeftColor: "rgba(16,185,129,0.4)",
                  paddingLeft: 10,
                  marginVertical: 6,
                }}
              >
                {block.lines.map((line, j) => (
                  <Text key={j} style={{ fontSize, color: "rgba(209,250,229,0.7)", lineHeight, fontStyle: "italic" }}>
                    {renderInline(line, "rgba(209,250,229,0.7)", fontSize)}
                  </Text>
                ))}
              </View>
            );

          case "list":
            return (
              <View key={i} style={{ marginVertical: 4 }}>
                {block.items.map((item, j) => (
                  <View key={j} style={{ flexDirection: "row", marginBottom: 3 }}>
                    <Text style={{ fontSize, color: "#10b981", lineHeight, marginRight: 6, fontWeight: "600" }}>
                      {block.ordered ? `${j + 1}.` : "•"}
                    </Text>
                    <Text style={{ fontSize, color, lineHeight, flex: 1 }}>
                      {renderInline(item, color, fontSize)}
                    </Text>
                  </View>
                ))}
              </View>
            );

          case "table": {
            const headerRow = block.rows[0];
            const dataRows = block.rows.slice(1);
            const numCols = headerRow.length;
            const isMobile = Platform.OS !== 'web';
            const cellMinWidth = Math.max(100, Math.floor(300 / numCols));
            const cellStyle = isMobile
              ? { minWidth: cellMinWidth, padding: 10 }
              : { flex: 1, padding: 8 };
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
                    borderColor: "rgba(16,185,129,0.2)",
                    borderRadius: 8,
                    overflow: "hidden",
                  }}
                >
                  {/* Header */}
                  <View style={{ flexDirection: "row", backgroundColor: "rgba(16,185,129,0.08)" }}>
                    {headerRow.map((cell, j) => (
                      <View
                        key={j}
                        style={{
                          ...cellStyle,
                          borderRightWidth: j < numCols - 1 ? 1 : 0,
                          borderRightColor: "rgba(16,185,129,0.15)",
                        }}
                      >
                        <Text style={{ fontSize: fontSize - 1, fontWeight: "700", color: "#ffffff" }}>
                          {renderTableCell(cell, "#ffffff", fontSize - 1)}
                        </Text>
                      </View>
                    ))}
                  </View>
                  {/* Data rows */}
                  {dataRows.map((row, r) => (
                    <View
                      key={r}
                      style={{
                        flexDirection: "row",
                        backgroundColor: r % 2 === 0 ? "rgba(255,255,255,0.02)" : "transparent",
                        borderTopWidth: 1,
                        borderTopColor: "rgba(16,185,129,0.1)",
                      }}
                    >
                      {row.map((cell, j) => (
                        <View
                          key={j}
                          style={{
                            ...cellStyle,
                            borderRightWidth: j < row.length - 1 ? 1 : 0,
                            borderRightColor: "rgba(16,185,129,0.1)",
                          }}
                        >
                          <Text style={{ fontSize: fontSize - 1, color, lineHeight: lineHeight - 3 }}>
                            {renderTableCell(cell, color, fontSize - 1)}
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
              <Text key={i} style={{ fontSize, color, lineHeight, fontWeight, marginBottom: 4 }}>
                {renderInline(text, color, fontSize)}
              </Text>
            );
          }
        }
      })}
    </View>
  );
}