import { cn } from "@/shared/utils/cn";

// Page header inside the content surface (DESIGN.md 6.3): exactly one visible
// h1 with the .page-title token, an optional one-line description, and primary
// or secondary actions on the inline end. Contextual search fields belong in
// this header band or the page filter bar, never in the shell top bar.
export default function PageHeader({ title, description, actions, className, ...props }) {
  return (
    <header className={cn("page-header", className)} data-page-header="" {...props}>
      <div className="page-header__text">
        <h1 className="page-title">{title}</h1>
        {description ? <p className="page-header__description">{description}</p> : null}
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
    </header>
  );
}
