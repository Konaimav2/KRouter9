import { cn } from "@/shared/utils/cn";

export default function PageHeader({ title, description, actions, className, ...props }) {
  return (
    <header className={cn("page-header", className)} {...props}>
      <div className="page-header__text">
        <h1 className="page-title">{title}</h1>
        {description ? <p className="page-header__description">{description}</p> : null}
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
    </header>
  );
}
