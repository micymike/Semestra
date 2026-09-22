/**
 * Visual Plan types for math visualization.
 * Used by MathGPT to generate step-by-step visual explanations.
 */

export type VisualizationJobStatus = 'pending' | 'processing' | 'validating' | 'rendering' | 'narrating' | 'muxing' | 'complete' | 'failed';

export interface VisualObject {
  type: string;
  id: string;
  content?: string;
  position?: number[];
  color?: string;
  expression?: string;
  x_range?: number[];
  y_range?: number[];
  x_label?: string;
  y_label?: string;
  [key: string]: unknown;
}

export interface VisualAnimation {
  action: string;
  target?: string;
  duration?: number;
  [key: string]: unknown;
}

export interface VisualScene {
  id: string;
  narration?: string;
  objects: VisualObject[];
  animations?: VisualAnimation[];
}

export interface VisualPlan {
  concept: string;
  title: string;
  duration_estimate?: number;
  requires_narration?: boolean;
  scenes: VisualScene[];
}
