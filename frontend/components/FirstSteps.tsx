import { Button, ButtonLink } from "./Button";
import { SectionTitle } from "./PageHeader";

/** Figma "OnboardingStep" State. */
type StepState = "done" | "active" | "upcoming";

/** The title is also the label of the step's action. */
type Step = { title: string; description: string; href?: string };

// A task needs a project and a project needs a client: the order every new account follows.
const STEPS: Step[] = [
  {
    title: "Registrar cliente",
    description: "Cada proyecto pertenece a un cliente: cargá su nombre y sus contactos.",
    href: "/clients/new",
  },
  {
    title: "Crear proyecto",
    description: "Elegí el cliente, sumá etapas si las necesitás y poné una fecha de entrega.",
    href: "/projects/new",
  },
  {
    title: "Crear tarea",
    description: "Desglosá tu proyecto en tareas, anotá lo que tenés que hacer y para cuándo.",
  },
];

const CARD: Record<StepState, string> = {
  done: "border border-line",
  active: "border-2 border-green",
  upcoming: "border border-dashed border-line",
};

const BADGE: Record<StepState, string> = {
  done: "bg-light-green text-green",
  active: "bg-yellow text-green",
  upcoming: "border-[1.5px] border-line-strong text-secondary",
};

function Check() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M3 8.5L6.5 12L13 4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

type FirstStepsProps = {
  /** The step to take next: 1 without clients, 2 without projects, 3 without tasks. */
  current: 1 | 2 | 3;
  /** Action of the task step: it opens the "Nueva tarea" modal instead of navigating. */
  onCreateTask?: () => void;
};

/** First-run guide of Hoy: client, project and task, with the next step highlighted. */
export function FirstSteps({ current, onCreateTask }: FirstStepsProps) {
  return (
    <section aria-labelledby="first-steps-title" className="flex flex-col gap-4">
      <SectionTitle id="first-steps-title">Primeros pasos</SectionTitle>
      <ol className="grid gap-4 md:grid-cols-3">
        {STEPS.map((step, i) => {
          const number = i + 1;
          const state: StepState = number < current ? "done" : number === current ? "active" : "upcoming";
          return (
            <li
              key={step.title}
              aria-current={state === "active" ? "step" : undefined}
              className={`flex flex-col items-start gap-3 rounded-[20px] bg-cream p-6 ${CARD[state]}`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`flex size-8 items-center justify-center rounded-full text-small-strong ${BADGE[state]}`}
                >
                  {state === "done" ? <Check /> : number}
                </span>
                <h3 className={`text-normal ${state === "upcoming" ? "text-secondary" : "text-green"}`}>
                  {/* The check only shows it visually: say it for screen readers. */}
                  {state === "done" && <span className="sr-only">Listo: </span>}
                  {step.title}
                </h3>
              </div>
              <p className="text-small text-secondary">{step.description}</p>
              {state === "active" &&
                (step.href ? (
                  <ButtonLink href={step.href}>{step.title}</ButtonLink>
                ) : (
                  <Button onClick={onCreateTask}>{step.title}</Button>
                ))}
              {/* Upcoming steps show their action disabled, so it's clear what comes next. */}
              {state === "upcoming" && (
                <Button variant="secondary" disabled>
                  {step.title}
                </Button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
