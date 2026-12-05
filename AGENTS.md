# OrderPilot Engineering & UI/UX Instructions

OrderPilot is a multi-tenant B2B SaaS platform (`backend/`: Express 5 + Drizzle ORM + PostgreSQL + Redis; `frontend/`: React 19 + Vite + TypeScript + Tailwind CSS v4 + React Hook Form + Zod + TanStack Query + Lucide).

## Skills to Activate for UI Tasks

- **Design System & SaaS Standards**: Activate `premium-saas-design` for color, typography, spacing, component standards, and anti-slop rules.
- **Workflow**: Activate `saas-workflow` for the 12-stage discovery-to-QA process. Inspect existing code before writing UI; define tokens/primitives before building pages.
- **Design Intelligence & Craft**: Use `ui-ux-pro-max`, `frontend-design`, and `impeccable` for domain-appropriate visual direction, layout critique, and polish.

## MCP Tools & When to Use Them

- **`context7`**: Fetch up-to-date docs for React 19, React Router v7, Tailwind CSS v4, Zod v4, React Hook Form, or shadcn/ui before guessing APIs.
- **`shadcn`**: Discover/add accessible UI primitives when `components.json` is configured.
- **`playwright` / `chrome-devtools`**: Launch and inspect rendered pages, test forms/navigation, check responsive viewports (`375px` mobile & `1280px+` desktop), and inspect console/network errors.
- **`figma`**: Read design context/tokens when a Figma URL or file is provided (requires user OAuth sign-in).

## Architecture & Consistency Rules

- Preserve feature-sliced structure in `frontend/src/features/<domain>/{api,components,hooks,schemas,pages}`.
- Share base UI primitives under `frontend/src/components/ui/` and centralize design tokens in `frontend/src/index.css`.
- Keep all forms typed with Zod + React Hook Form, integrated via `apiClient`, with explicit loading, validation, error, and success states.
- Never modify unrelated backend or dashboard functionality without explicit scope.

## Browser QA Requirement

Follow [.agents/rules/visual-qa.md](./.agents/rules/visual-qa.md) on every UI change. Never claim browser QA passed without inspecting the rendered page.
