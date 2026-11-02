import React, { useEffect, useRef, useState } from 'react';
import { Platform, View, Text, StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

interface MathTextProps {
  text: string;
  fontSize?: number;
  color?: string;
  style?: any;
}

const KATEX_HTML = (content: string, fontSize: number, color: string) => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css">
  <script src="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: ${fontSize}px;
      color: ${color};
      background: transparent;
      line-height: 1.6;
      padding: 4px 0;
      -webkit-text-size-adjust: 100%;
    }
    .math-block { margin: 8px 0; text-align: center; }
    .math-inline { }
    .text-part { white-space: pre-wrap; word-break: break-word; }
  </style>
</head>
<body>
  <div id="content">${content}</div>
  <script>
    (function() {
      function renderMath() {
        if (typeof katex === 'undefined') {
          setTimeout(renderMath, 100);
          return;
        }
        var elements = document.querySelectorAll('[data-math]');
        for (var i = 0; i < elements.length; i++) {
          var el = elements[i];
          var math = el.getAttribute('data-math');
          var display = el.getAttribute('data-display') === 'true';
          try {
            katex.render(math, el, {
              displayMode: display,
              throwOnError: false,
              errorColor: '#ef4444',
              strict: false,
              trust: true,
            });
          } catch (e) {
            el.textContent = math;
          }
        }
        var height = document.body.scrollHeight;
        window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ height: height }));
      }
      renderMath();
    })();
  </script>
</body>
</html>
`;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function processTextToHtml(text: string): string {
  if (!text) return '';

  let result = '';
  let remaining = text;

  const patterns: { regex: RegExp; display: boolean }[] = [
    { regex: /\\\[(.+?)\\\]/gs, display: true },
    { regex: /\$\$(.+?)\$\$/gs, display: true },
    { regex: /\\\((.+?)\\\)/g, display: false },
    { regex: /\$(.+?)\$/g, display: false },
  ];

  while (remaining.length > 0) {
    let earliestMatch: { match: RegExpMatchArray; display: boolean; index: number } | null = null;

    for (const { regex, display } of patterns) {
      const m = remaining.match(regex);
      if (m && m.index !== undefined) {
        if (!earliestMatch || m.index < earliestMatch.index) {
          earliestMatch = { match: m, display, index: m.index };
        }
      }
    }

    if (!earliestMatch) {
      result += `<span class="text-part">${escapeHtml(remaining)}</span>`;
      break;
    }

    const { match, display, index } = earliestMatch;

    if (index > 0) {
      result += `<span class="text-part">${escapeHtml(remaining.substring(0, index))}</span>`;
    }

    const mathContent = match[1].trim();
    const wrapperClass = display ? 'math-block' : 'math-inline';
    result += `<span class="${wrapperClass}" data-math="${escapeHtml(mathContent)}" data-display="${display}"></span>`;

    remaining = remaining.substring(index + match[0].length);
  }

  return result;
}

export function MathText({ text, fontSize = 15, color = '#11181C', style }: MathTextProps) {
  const [height, setHeight] = useState(40);
  const webViewRef = useRef<WebView>(null);

  if (!text) return null;

  const htmlContent = processTextToHtml(text);
  const fullHtml = KATEX_HTML(htmlContent, fontSize, color);

  if (Platform.OS === 'web') {
    return (
      <View style={[{ width: '100%' }, style]}>
        <div
          dangerouslySetInnerHTML={{
            __html: fullHtml
              .replace('<script>', '<script type="text/javascript">')
              .replace('window.ReactNativeWebView && window.ReactNativeWebView.postMessage', 'false && console.log'),
          }}
          style={{ width: '100%' }}
        />
      </View>
    );
  }

  return (
    <View style={[{ width: '100%', height }, style]}>
      <WebView
        ref={webViewRef}
        source={{ html: fullHtml }}
        style={{ width: '100%', height, backgroundColor: 'transparent' }}
        scrollEnabled={false}
        onMessage={(event) => {
          try {
            const data = JSON.parse(event.nativeEvent.data);
            if (data.height && data.height > 0) {
              setHeight(Math.ceil(data.height) + 4);
            }
          } catch {
            // ignore
          }
        }}
        javaScriptEnabled={true}
        originWhitelist={['*']}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
      />
    </View>
  );
}