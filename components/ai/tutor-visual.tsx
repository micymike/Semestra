import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polygon, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import {
  TUTOR_VISUAL_DEFAULT_COLOR,
  type TutorDiagram,
  type TutorGraph,
  type TutorVisual,
} from '@/lib/tutor-visual-protocol';

const WIDTH = 360;
const HEIGHT = 230;
const COLORS = [TUTOR_VISUAL_DEFAULT_COLOR, '#60a5fa', '#f59e0b'];

function scale(value: number, range: [number, number], start: number, end: number): number {
  return start + ((value - range[0]) / (range[1] - range[0])) * (end - start);
}

function wrapLabel(label: string, maxChars = 16): string[] {
  const words = label.trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';

  for (const word of words) {
    if (line && `${line} ${word}`.length > maxChars) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > 3) {
    lines.length = 3;
    lines[2] = `${lines[2].slice(0, maxChars - 1)}…`;
  }
  return lines;
}

function DiagramView({ visual }: { visual: TutorDiagram }) {
  const nodeById = new Map(visual.nodes.map((node) => [node.id, node]));
  const point = (node: TutorDiagram['nodes'][number]) => ({
    x: 28 + node.x * (WIDTH - 56),
    y: 24 + node.y * (HEIGHT - 48),
  });

  return (
    <Svg width="100%" height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      {visual.edges.map((edge, index) => {
        const from = nodeById.get(edge.from);
        const to = nodeById.get(edge.to);
        if (!from || !to) return null;
        const a = point(from);
        const b = point(to);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const length = Math.hypot(dx, dy);
        if (length === 0) return null;
        const ux = dx / length;
        const uy = dy / length;
        const sourceOffset = Math.min(54 / Math.max(Math.abs(ux), 0.001), 29 / Math.max(Math.abs(uy), 0.001));
        const targetOffset = sourceOffset;
        const start = { x: a.x + ux * sourceOffset, y: a.y + uy * sourceOffset };
        const end = { x: b.x - ux * targetOffset, y: b.y - uy * targetOffset };
        const arrowBase = { x: end.x - ux * 8, y: end.y - uy * 8 };
        const arrowSide = { x: -uy * 4, y: ux * 4 };
        return (
          <React.Fragment key={`edge-${index}`}>
            <Line x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke="rgba(209,250,229,0.55)" strokeWidth={2} />
            <Polygon
              points={`${end.x},${end.y} ${arrowBase.x + arrowSide.x},${arrowBase.y + arrowSide.y} ${arrowBase.x - arrowSide.x},${arrowBase.y - arrowSide.y}`}
              fill="rgba(209,250,229,0.75)"
            />
            {edge.label && (
              <SvgText
                x={(a.x + b.x) / 2}
                y={(a.y + b.y) / 2 - 5}
                fill="#d1fae5"
                fontSize={10}
                textAnchor="middle"
              >
                {edge.label.slice(0, 60)}
              </SvgText>
            )}
          </React.Fragment>
        );
      })}
      {visual.nodes.map((node, index) => {
        const { x, y } = point(node);
        const lines = wrapLabel(node.label);
        const nodeColor = COLORS[index % COLORS.length];
        return (
          <React.Fragment key={node.id}>
            <Rect
              x={x - 54}
              y={y - 29}
              width={108}
              height={58}
              rx={11}
              fill="rgba(10,20,17,0.96)"
              stroke={nodeColor}
              strokeWidth={1.5}
            />
            {lines.map((line, lineIndex) => (
              <SvgText
                key={`${node.id}-${lineIndex}`}
                x={x}
                y={y + (lineIndex - (lines.length - 1) / 2) * 14 + 4}
                fill="#f0fdf4"
                fontSize={11}
                fontWeight="600"
                textAnchor="middle"
              >
                {line}
              </SvgText>
            ))}
          </React.Fragment>
        );
      })}
    </Svg>
  );
}

function GraphView({ visual }: { visual: TutorGraph }) {
  const plot = { left: 42, right: 346, top: 18, bottom: 184 };
  const xAxisY = visual.yRange[0] <= 0 && visual.yRange[1] >= 0
    ? scale(0, visual.yRange, plot.bottom, plot.top)
    : plot.bottom;
  const yAxisX = visual.xRange[0] <= 0 && visual.xRange[1] >= 0
    ? scale(0, visual.xRange, plot.left, plot.right)
    : plot.left;
  const ticks = 4;

  return (
    <View>
      <Svg width="100%" height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
        {Array.from({ length: ticks + 1 }, (_, index) => {
          const x = plot.left + (index / ticks) * (plot.right - plot.left);
          const y = plot.top + (index / ticks) * (plot.bottom - plot.top);
          const xValue = visual.xRange[0] + (index / ticks) * (visual.xRange[1] - visual.xRange[0]);
          const yValue = visual.yRange[1] - (index / ticks) * (visual.yRange[1] - visual.yRange[0]);
          return (
            <React.Fragment key={`grid-${index}`}>
              <Line x1={x} y1={plot.top} x2={x} y2={plot.bottom} stroke="rgba(209,250,229,0.12)" />
              <Line x1={plot.left} y1={y} x2={plot.right} y2={y} stroke="rgba(209,250,229,0.12)" />
              <SvgText x={x} y={plot.bottom + 15} fill="#9ca3af" fontSize={9} textAnchor="middle">
                {Number(xValue.toFixed(2))}
              </SvgText>
              <SvgText x={plot.left - 7} y={y + 3} fill="#9ca3af" fontSize={9} textAnchor="end">
                {Number(yValue.toFixed(2))}
              </SvgText>
            </React.Fragment>
          );
        })}
        <Line x1={plot.left} y1={xAxisY} x2={plot.right} y2={xAxisY} stroke="#d1fae5" strokeWidth={1.5} />
        <Line x1={yAxisX} y1={plot.top} x2={yAxisX} y2={plot.bottom} stroke="#d1fae5" strokeWidth={1.5} />
        {visual.series.map((series, seriesIndex) => {
          const color = series.color ?? COLORS[seriesIndex % COLORS.length];
          const points = series.points.map(([x, y]) =>
            `${scale(x, visual.xRange, plot.left, plot.right)},${scale(y, visual.yRange, plot.bottom, plot.top)}`,
          ).join(' ');
          return (
            <React.Fragment key={`series-${seriesIndex}`}>
              <Polyline points={points} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
              {series.points.map(([x, y], pointIndex) => (
                <Circle
                  key={`point-${pointIndex}`}
                  cx={scale(x, visual.xRange, plot.left, plot.right)}
                  cy={scale(y, visual.yRange, plot.bottom, plot.top)}
                  r={3}
                  fill={color}
                />
              ))}
            </React.Fragment>
          );
        })}
        {visual.xLabel && (
          <SvgText x={plot.right} y={HEIGHT - 5} fill="#d1fae5" fontSize={10} textAnchor="end">
            {visual.xLabel.slice(0, 24)}
          </SvgText>
        )}
        {visual.yLabel && (
          <SvgText x={9} y={plot.top} fill="#d1fae5" fontSize={10}>
            {visual.yLabel.slice(0, 24)}
          </SvgText>
        )}
      </Svg>
      {visual.series.some((series) => series.label) && (
        <View style={styles.legend}>
          {visual.series.map((series, index) => series.label ? (
            <View key={`legend-${index}`} style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: series.color || COLORS[index % COLORS.length] }]} />
              <Text style={styles.legendText}>{series.label}</Text>
            </View>
          ) : null)}
        </View>
      )}
    </View>
  );
}

export function TutorVisualCard({ visual }: { visual: TutorVisual }) {
  return (
    <View style={styles.card}>
      {visual.title && <Text style={styles.title}>{visual.title}</Text>}
      {visual.type === 'diagram' ? <DiagramView visual={visual} /> : <GraphView visual={visual} />}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginVertical: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.24)',
    backgroundColor: 'rgba(16,185,129,0.045)',
  },
  title: {
    marginBottom: 4,
    color: '#d1fae5',
    fontSize: 12,
    fontWeight: '700',
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 30,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  legendText: {
    color: '#d1fae5',
    fontSize: 10,
  },
});
