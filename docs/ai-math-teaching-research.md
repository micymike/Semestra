# AI Math Teaching Visualization — Research Findings

**Date researched:** September 18, 2026  
**Researcher:** CodeArts AI Agent  
**Purpose:** Evaluate open-source tools for AI-generated mathematical teaching videos in Semestra

---

## 1. Manim Community Edition (ManimCE)

**Source:** https://github.com/ManimCommunity/manim  
**PyPI:** https://pypi.org/project/manim/  
**License:** MIT (double-licensed: 3blue1brown LLC + Manim Community Developers, both MIT)  
**Stars:** 40.9k | **Forks:** 3.1k | **Commits:** 6,337  
**Latest version:** 0.21.0 (Aug 10, 2026)  
**Python requirement:** >=3.11  

### What it does
Manim is a Python animation engine for creating mathematical animations programmatically. It was originally created by Grant Sanderson (3Blue1Brown) and forked by the community for continued development.

### Architecture/Pipeline
- Write Python `Scene` classes with `construct()` methods
- Use built-in mobjects (Circle, Square, FunctionGraph, etc.)
- Apply animations (Create, Transform, FadeOut, etc.)
- Render via CLI: `manim -ql example.py SquareToCircle`
- Output: `.mp4` video file (or `.gif`, `.png`)

### Capabilities
- **Equations:** Full LaTeX rendering via MathTex/Tex
- **Graphs:** FunctionGraph, ParametricFunction, ImplicitFunction
- **Geometric objects:** Circle, Square, Triangle, Polygon, etc.
- **Vectors:** Arrow, Vector
- **Matrices:** Matrix mobject
- **Transformations:** Transform, ReplacementTransform, ApplyMethod
- **Highlights:** Indicate, SurroundingRectangle, FadeToColor
- **Camera movement:** MovingCameraScene with camera.frame shifting/zooming
- **Step-by-step derivations:** Sequential Transform animations on MathTex objects
- **3D support:** ThreeDScene with Surface, Sphere, Cube, etc.

### License & Commercial Use
- **MIT License** — commercial use is explicitly permitted
- No attribution beyond license header required (though recommended)

### Maintenance & Activity
- Actively maintained (latest release Aug 2026)
- Official Docker image: `manimcommunity/manim` on DockerHub
- Active Discord community, Reddit, documentation on ReadTheDocs
- Currently undergoing a major refactor (new feature contributions paused)

### Production Readiness
- **Suitable as a server-side rendering dependency**
- Requires: Python 3.11+, ffmpeg, LaTeX distribution (texlive)
- Docker image available — ideal for isolated rendering
- Rendering is CPU-intensive (seconds to minutes per scene)
- **NOT suitable for frontend/browser** — it's a heavy Python framework

### Conclusion
**RECOMMENDED** as the rendering engine for Semestra's math visualization feature. MIT license, active maintenance, Docker support, and comprehensive mathematical animation capabilities make it the best choice.

---

## 2. SymPy

**Source:** https://github.com/sympy/sympy  
**Website:** https://www.sympy.org/  
**License:** BSD (3-clause)  
**Latest version:** 1.12 (May 2023)  

### What it does
SymPy is a Python library for symbolic mathematics. It aims to be a full-featured Computer Algebra System (CAS) while keeping code simple and extensible.

### Architecture
- Pure Python, written entirely in Python
- Only depends on `mpmath` (pure Python arbitrary precision arithmetic)
- Embeddable in other applications
- Can be used as a library or interactive tool

### Capabilities (relevant to math validation)
- **Derivatives:** `sympy.diff(expr, x)` — symbolic differentiation
- **Integrals:** `sympy.integrate(expr, x)` — symbolic integration
- **Limits:** `sympy.limit(expr, x, point)` — limit computation
- **Equation solving:** `sympy.solve(expr, x)` — algebraic equation solving
- **Simplification:** `sympy.simplify(expr)` — expression simplification
- **Expression parsing:** `sympy.sympify("x**2 + 2*x")` — parse string to expression
- **LaTeX output:** `sympy.latex(expr)` — convert expression to LaTeX
- **Equality checking:** `sympy.simplify(a - b) == 0` — verify two expressions are equal
- **Domain validation:** Check for division by zero, log of negative, etc.

### License & Commercial Use
- **BSD License** — commercial use is explicitly permitted
- Lightweight, no heavy dependencies

### Production Readiness
- **Suitable as a server-side validation dependency**
- Extremely lightweight (pure Python + mpmath)
- Fast execution for typical mathematical expressions
- Well-documented, stable API
- Used by SageMath, PyTorch, Spyder, and many other production systems

### Conclusion
**RECOMMENDED** as the mathematical validation layer. BSD license, lightweight, and purpose-built for exactly the kind of verification Semestra needs (checking LLM-generated derivatives, integrals, etc.).

---

## 3. MathLens (shuyicc/MathLens)

**Source:** https://github.com/shuyicc/MathLens  
**License:** CC BY-NC 4.0 (Attribution-NonCommercial 4.0 International)  
**Stars:** 356 | **Commits:** 3 (as of Mar 2026)  

### What it does
MathLens is a **Cursor Agent Skill** (not a library). You paste a math problem into Cursor, and it automatically:
1. Analyzes the problem
2. Creates an SVG HTML visualization
3. Writes a storyboard with narration
4. Generates TTS audio via `edge-tts`
5. Scaffolds Manim code
6. Implements animations
7. Renders and validates the video

### Architecture
- 8-step pipeline: Analysis → HTML Visual → Storyboard → TTS → Audio Validate → Manim Scaffold → Animation → Render
- Uses `edge-tts` for narration (Microsoft Edge TTS, free)
- Uses Manim CE for rendering
- `wait_for_narration(keyword)` mechanism for audio-animation sync
- `assert_geometry()` for geometric coordinate validation
- Designed to run inside Cursor IDE with an AI agent

### License & Commercial Use
- **CC BY-NC 4.0 — NON-COMMERCIAL USE ONLY**
- Commercial use requires written permission from the author
- **CANNOT be used in Semestra (a commercial product) without explicit licensing**

### Production Readiness
- Only 3 commits — extremely early stage
- It's a Cursor Agent Skill, not a Python library or npm package
- Not installable as a dependency
- The pipeline concepts are informative but the code cannot be reused commercially

### Conclusion
**NOT RECOMMENDED** for direct use in Semestra due to the CC BY-NC 4.0 license. However, its 8-step pipeline architecture is architecturally informative for designing Semestra's own pipeline. The concept of `wait_for_narration(keyword)` for audio-animation sync is worth adopting.

---

## 4. KimiK3Manim (HarleyCoops/KimiK3Manim)

**Source:** https://github.com/HarleyCoops/KimiK3Manim  
**License:** MIT  
**Stars:** 143 | **Commits:** 72 | **Updated:** Jul 29, 2026  

### What it does
KimiK3Manim is a standalone pipeline that uses a swarm of 6 Kimi K3 AI agents to generate math/physics explainer animations rendered with Manim CE.

### Architecture (6-agent swarm)
1. **Concept Scout** (`kimi-k3`) — builds prerequisite knowledge graph
2. **Mathematical Enricher** (`kimi-k3`) — adds LaTeX, symbol tables, worked examples
3. **Visual Designer** (`kimi-k3` vision) — palette, shot plan, camera notes
4. **Narrative Composer** (`kimi-k3`) — scene-by-scene screenplay
5. **Manim Coder** (`kimi-k3`) — generates runnable Manim Python source
6. **Render Critic** (`kimi-k3` vision) — judges rendered frames, iterates

Each agent emits a Pydantic-validated JSON artifact. A deterministic supervisor sequences the stages and manages a repair loop (default 3 rounds).

### Key Architectural Insights (applicable to Semestra)
- **Structured JSON artifacts** between stages (not freeform text)
- **Pydantic models** for strict output validation
- **Render Critic loop** — AI judges its own output and iterates
- **`e2b_sandbox/`** directory — they use E2B for sandboxed rendering
- **MCP server** — exposes pipeline as Model Context Protocol tools
- **Artifact persistence** — each stage's output saved as JSON for debugging/resumption

### License & Commercial Use
- **MIT License** — commercial use permitted
- But: tightly coupled to Kimi K3 model (requires Kimi subscription or API key)

### Production Readiness
- Not a library — it's a standalone pipeline
- Requires Python 3.13+, ffmpeg, LaTeX, Kimi K3 access
- Not installable as a dependency
- The architecture is informative but the code is not reusable as-is

### Conclusion
**NOT RECOMMENDED** for direct use (tightly coupled to Kimi K3, not a library). However, its architecture provides an excellent reference for Semestra's design:
- Structured JSON artifacts between pipeline stages
- Pydantic/strict schema validation
- Render critic feedback loop
- Sandboxed rendering via E2B or Docker

---

## 5. MathGPT

**Note:** No reliable public source was found that explicitly describes MathGPT's internal technology stack or whether it uses Manim, MathLens, or any particular rendering framework.

**What is publicly known:**
- MathGPT is an AI-powered math solver/assistant
- It can solve math problems and show step-by-step work
- Some versions can generate visual explanations

**What is NOT confirmed:**
- Whether MathGPT internally uses Manim for animation
- Whether MathGPT uses any specific rendering pipeline
- Whether MathGPT's video generation is available as an API

### Conclusion
**INSUFFICIENT INFORMATION** to make any architectural decisions based on MathGPT. We do not claim MathGPT uses any particular technology. Semestra's implementation will be built on confirmed open-source tools (Manim CE + SymPy) with our own pipeline.

---

## 6. Other Relevant Projects Discovered

### edge-tts
- **License:** MIT (part of Microsoft Edge TTS)
- **What:** Free TTS using Microsoft Edge's online voices
- **Relevance:** Used by MathLens for narration; no API key required; high quality voices
- **Commercial use:** Yes (MIT)
- **Note:** Depends on Microsoft's free TTS service; not guaranteed to remain available

### ManimGL (3b1b/manim)
- **License:** MIT
- **What:** Grant Sanderson's personal version of Manim (OpenGL-based)
- **Relevance:** More performant but less documented than ManimCE
- **Not recommended:** ManimCE is better documented and community-maintained

---

## Summary Comparison Table

| Project | License | Commercial Use | Role | Recommended for Semestra |
|---------|---------|---------------|------|-------------------------|
| Manim CE | MIT | Yes | Renderer (video generation) | **YES** |
| SymPy | BSD | Yes | Math validation (CAS) | **YES** |
| MathLens | CC BY-NC 4.0 | No | Reference architecture only | No (license) |
| KimiK3Manim | MIT | Yes | Reference architecture only | No (not a library) |
| MathGPT | Unknown | Unknown | Unknown | No (insufficient info) |
| edge-tts | MIT | Yes | TTS narration | **YES** (with fallback) |

---

## Key Takeaways for Semestra

1. **Manim CE is the right renderer** — MIT license, active maintenance, Docker support, comprehensive math animation capabilities
2. **SymPy is the right validation layer** — BSD license, lightweight, purpose-built for symbolic math verification
3. **MathLens's pipeline architecture is informative** but its code cannot be reused (CC BY-NC)
4. **KimiK3Manim's structured artifact approach is worth adopting** — JSON schemas between pipeline stages, not freeform LLM output
5. **The LLM should NOT generate arbitrary Manim code** — it should produce a structured Visual Plan that is translated to Manim via safe templates
6. **Rendering must be sandboxed** — use the official `manimcommunity/manim` Docker image
7. **edge-tts is a good free TTS option** — but should be abstracted behind a provider interface for future swapping

---

*Research completed on September 18, 2026. All links verified at time of research.*