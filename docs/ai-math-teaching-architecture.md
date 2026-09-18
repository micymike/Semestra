# AI Math Teaching Visualization — Architecture & Design

**Date:** September 18, 2026  
**Status:** Implementation in progress  

---

## A. What the Research Confirms

1. **Manim Community Edition** (MIT, v0.21.0) is the best open-source renderer for mathematical animations. It produces `.mp4` videos, has a Docker image, and supports equations, graphs, geometry, vectors, matrices, transformations, camera movement, and step-by-step derivations.

2. **SymPy** (BSD, v1.12) is the right tool for mathematical validation. It can verify derivatives, integrals, limits, equation solving, and expression equality — all in pure Python with no heavy dependencies.

3. **MathLens** (CC BY-NC 4.0) cannot be used commercially but its 8-step pipeline architecture is informative.

4. **KimiK3Manim** (MIT) is not a reusable library but its structured-artifact approach (Pydantic JSON schemas between stages) is the right pattern.

5. **MathGPT**: No verified public information about its internal technology. We make no claims about it.

---

## B. Recommended Open-Source Components

| Component | Purpose | License | How Used |
|-----------|---------|---------|----------|
| Manim CE | Video rendering | MIT | Docker-isolated worker |
| SymPy | Math validation | BSD | Python script in Docker worker |
| edge-tts | Narration TTS | MIT | Python script in Docker worker |
| NestJS | API + job queue | MIT | Existing backend |

---

## C. Licensing Concerns

- **Manim CE**: MIT — no concerns
- **SymPy**: BSD — no concerns
- **edge-tts**: MIT — no concerns, but depends on Microsoft's free TTS endpoint (not guaranteed permanent)
- **MathLens**: CC BY-NC 4.0 — **NOT USED**, architecture referenced only
- All components permit commercial use

---

## D. Proposed Architecture

### Pipeline Overview

```
Student asks question
        ↓
AI Tutor (existing Guided Learning)
        ↓
LLM decides: requires_visualization?
        ↓ Yes
LLM produces Visual Plan (structured JSON)
        ↓
POST /study/visualizations (NestJS API)
        ↓
SymPy validation (in Docker worker)
        ↓  valid?
Manim template renderer (in Docker worker)
        ↓
edge-tts narration (in Docker worker)
        ↓
Audio + video mux (ffmpeg)
        ↓
Upload .mp4 to Supabase Storage
        ↓
Update job status → frontend polls/receives
        ↓
Visualization appears in study session
        ↓
AI continues: "Now based on what you saw..."
```

### Visual Plan Schema (LLM output — NOT Manim code)

```typescript
interface VisualPlan {
  concept: string;                    // e.g. "derivative_intuition"
  title: string;                      // "The Derivative as Slope"
  duration_estimate: number;          // seconds
  requires_narration: boolean;
  scenes: VisualScene[];
}

interface VisualScene {
  id: string;
  narration: string;                  // TTS text for this scene
  objects: VisualObject[];
  animations: VisualAnimation[];
}

type VisualObject =
  | { type: 'function'; expression: string; color?: string; x_range?: [number, number] }
  | { type: 'point'; x: number; y: number; label?: string; color?: string }
  | { type: 'vector'; components: [number, number]; origin?: [number, number]; label?: string }
  | { type: 'equation'; latex: string; position?: 'top' | 'center' | 'bottom' }
  | { type: 'shape'; shape: 'circle' | 'square' | 'triangle' | 'line'; params: Record<string, number>; color?: string }
  | { type: 'axes'; x_range: [number, number]; y_range: [number, number] }
  | { type: 'text'; content: string; position?: [number, number]; color?: string };

type VisualAnimation =
  | { action: 'draw'; target: string }              // draw an object
  | { action: 'transform'; from: string; to: string } // morph one object into another
  | { action: 'move'; target: string; to: [number, number] }
  | { action: 'fade_in'; target: string }
  | { action: 'fade_out'; target: string }
  | { action: 'highlight'; target: string; color?: string }
  | { action: 'wait'; duration: number }
  | { action: 'show_equation_step'; from: string; to: string }; // step-by-step derivation
```

### Backend Architecture

```
backend/src/visualization/
├── visualization.module.ts        — NestJS module
├── visualization.controller.ts    — REST API endpoints
├── visualization.service.ts       — Job management, Supabase storage
├── dto/
│   ├── create-visualization.dto.ts — Request validation
│   └── visual-plan.dto.ts          — Visual Plan schema validation
└── templates/
    └── manim-templates.py          — Manim scene templates (Python)

backend/scripts/render/
├── render_worker.py               — Main rendering script (runs in Docker)
├── validate_math.py               — SymPy validation script
├── generate_tts.py                — edge-tts narration script
└── requirements.txt               — Python deps: manim, sympy, edge-tts
```

### API Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/study/visualizations` | Create visualization job from Visual Plan |
| GET | `/study/visualizations/:id` | Poll job status |
| GET | `/study/visualizations/:id/video` | Get video URL (when complete) |

### Job States
`pending` → `validating` → `rendering` → `narrating` → `muxing` → `complete` | `failed`

### Docker Rendering

The rendering worker runs inside the official `manimcommunity/manim` Docker image with additional `sympy` and `edge-tts` packages:

```dockerfile
FROM manimcommunity/manim:latest
RUN pip install sympy edge-tts
COPY render_worker.py /app/
COPY validate_math.py /app/
COPY generate_tts.py /app/
```

Security constraints:
- No network access (except edge-tts endpoint, configurable)
- CPU limit: 2 cores
- Memory limit: 2GB
- Execution timeout: 120 seconds
- Temporary working directory, cleaned after render
- Output validated (must be a valid .mp4 file)

### Frontend Integration

```
components/ai/
├── study-session.tsx              — existing, modified to show visualizations
└── math-visualization.tsx         — NEW: renders video inline in chat
```

The `StudyMessage` type is extended:
```typescript
interface StudyMessage {
  // ...existing fields...
  visualizationId?: string;        // job ID for async visualization
  visualizationStatus?: 'pending' | 'rendering' | 'complete' | 'failed';
}
```

### Guided Learning Flow Integration

```
DIAGNOSE → TEACH → VISUALIZE (if useful) → PRACTICE → ASSESS → SUMMARY
```

The LLM's system prompt (in `guided-learning-prompt.ts`) is extended to include:
- When to request visualization
- How to emit a Visual Plan in the response
- The structured marker `[ACTION: VISUALIZE]` triggers the frontend to call the API

---

## E. What Should Be Built vs Reused

| Component | Build | Reuse |
|-----------|-------|-------|
| Visual Plan schema | Build | — |
| SymPy validation | Build (script) | SymPy library |
| Manim scene templates | Build (templates) | Manim CE library |
| TTS narration | Build (script) | edge-tts library |
| API endpoints | Build | NestJS framework |
| Job queue | Build (simple in-memory + DB) | — |
| Frontend component | Build | — |
| Docker image | Build (Dockerfile) | manimcommunity/manim base |

---

## F. MVP Limitations

### Supported Visual Primitives (3-5)
1. **Function graph** — plot f(x) with axes
2. **Equation display/transformation** — LaTeX equation with step-by-step transforms
3. **Geometric shapes** — circle, square, triangle, line
4. **Point/vector** — labeled points and vectors
5. **Highlight/annotation** — highlight objects with color

### Supported Demo Concepts (3-5)
1. **Derivative intuition** — secant approaching tangent
2. **Quadratic functions** — parabola with vertex/roots
3. **Vectors** — vector addition and scalar multiplication
4. **Basic geometry** — Pythagorean theorem
5. **Limits** — function approaching a point

### What is NOT in the MVP
- 3D scenes (Manim supports them but we limit to 2D for MVP)
- Interactive/manipulable visualizations (video only, not interactive)
- Arbitrary LLM-generated Manim code (only template-based)
- Real-time streaming render (async job only)
- Multiple TTS providers (edge-tts only, with abstraction for future)
- Formal verification of all math (SymPy validates what it can; documented limitations)

---

## G. Security Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| LLM generates malicious Manim code | **LLM does NOT generate Manim code.** It produces a Visual Plan JSON. Manim code is generated from safe templates. |
| SymPy injection | SymPy's `sympify` is sandboxed; only safe math expressions allowed |
| Docker escape | Official Manim Docker image, no privileged mode, resource limits |
| Resource exhaustion | CPU/memory/timeout limits on Docker container |
| Temporary file accumulation | Working directory cleaned after each render |
| Network exfiltration | Docker container has no network access (except edge-tts) |
| Untrusted video output | Output validated as .mp4 before serving |

---

## H. Cost Considerations

| Cost Source | Mitigation |
|-------------|------------|
| LLM tokens for Visual Plan | Visual Plan is small JSON (~500 tokens); only generated when visualization is useful |
| Manim rendering (CPU) | Docker worker, 2 CPU limit, 120s timeout; async, doesn't block API |
| TTS (edge-tts) | Free (Microsoft Edge TTS endpoint) |
| Video storage | Supabase Storage; videos cached and reused for identical visual plans |
| Bandwidth | Videos are short (5-30s), low quality (480p for MVP) |

### Caching Strategy
- Hash the Visual Plan JSON → use as cache key
- If a student requests the same visualization, serve cached video
- Store video URL in Supabase with the hash for lookup

---

## Environment Configuration

### Backend `.env` additions
```bash
# Visualization rendering
VISUALIZATION_DOCKER_IMAGE=manimcommunity/manim:latest
VISUALIZATION_TIMEOUT_MS=120000
VISUALIZATION_CPU_LIMIT=2
VISUALIZATION_MEMORY_LIMIT=2g
VISUALIZATION_OUTPUT_QUALITY=ql   # ql=480p, qm=720p, qh=1080p
TTS_VOICE=en-US-JennyNeural        # edge-tts voice
```

### Docker setup
The rendering Docker container is launched on-demand by the NestJS service using `child_process.exec`. The Manim Docker image must be pre-pulled on the server.

---

## Local Development

1. **Without Docker rendering** (frontend dev): The visualization component shows a placeholder with the Visual Plan JSON. No video is rendered.

2. **With Docker rendering** (full stack):
   ```bash
   docker pull manimcommunity/manim:latest
   docker build -t semestra-renderer -f backend/scripts/render/Dockerfile backend/scripts/render/
   ```

3. **Run tests**:
   ```bash
   cd backend && npm test
   npx tsc --noEmit  # frontend type check
   ```