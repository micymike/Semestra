/**
 * Visual Plan Schema — shared between frontend and backend.
 *
 * The LLM produces a VisualPlan (structured JSON). The backend validates
 * the math with SymPy, then translates it into Manim Python code via
 * safe templates. The LLM NEVER generates Manim code directly.
 */

// ─── Visual Objects ─────────────────────────────────────────────────────────────

export type VisualObject =
  | {
      type: 'axes';
      id: string;
      x_range: [number, number];
      y_range: [number, number];
      x_label?: string;
      y_label?: string;
    }
  | {
      type: 'function';
      id: string;
      expression: string;
      color?: string;
      x_range?: [number, number];
    }
  | {
      type: 'point';
      id: string;
      x: number;
      y: number;
      label?: string;
      color?: string;
    }
  | {
      type: 'vector';
      id: string;
      components: [number, number];
      origin?: [number, number];
      label?: string;
      color?: string;
    }
  | {
      type: 'equation';
      id: string;
      latex: string;
      position?: 'top' | 'center' | 'bottom';
    }
  | {
      type: 'shape';
      id: string;
      shape: 'circle' | 'square' | 'triangle' | 'line';
      params: Record<string, number>;
      color?: string;
    }
  | {
      type: 'text';
      id: string;
      content: string;
      position?: [number, number];
      color?: string;
    };

// ─── Visual Animations ──────────────────────────────────────────────────────────

export type VisualAnimation =
  | { action: 'draw'; target: string }
  | { action: 'transform'; from: string; to: string }
  | { action: 'move'; target: string; to: [number, number] }
  | { action: 'fade_in'; target: string }
  | { action: 'fade_out'; target: string }
  | { action: 'highlight'; target: string; color?: string }
  | { action: 'wait'; duration: number }
  | { action: 'show_equation_step'; from: string; to: string };

// ─── Scene ──────────────────────────────────────────────────────────────────────

export interface VisualScene {
  id: string;
  narration: string;
  objects: VisualObject[];
  animations: VisualAnimation[];
}

// ─── Visual Plan ────────────────────────────────────────────────────────────────

export interface VisualPlan {
  concept: string;
  title: string;
  duration_estimate: number;
  requires_narration: boolean;
  scenes: VisualScene[];
}

// ─── Visualization Decision ─────────────────────────────────────────────────────

export interface VisualizationDecision {
  requires_visualization: boolean;
  reason: string;
  visual_type: 'graph' | 'equation' | 'geometry' | 'vector' | 'none';
  concept?: string;
}

// ─── Job Status ─────────────────────────────────────────────────────────────────

export type VisualizationJobStatus =
  | 'pending'
  | 'validating'
  | 'rendering'
  | 'narrating'
  | 'muxing'
  | 'complete'
  | 'failed';

export interface VisualizationJob {
  id: string;
  userId: string;
  sessionId?: string;
  status: VisualizationJobStatus;
  visualPlan: VisualPlan;
  videoUrl?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
  planHash: string;
}

// ─── Validation Result ──────────────────────────────────────────────────────────

export interface ValidationIssue {
  object_id: string;
  field: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
  validated_expressions?: Record<string, string>;
}