import type { HTMLAttributes, ReactNode } from "react";
import { ArrowUpRight, Radio, Sparkles } from "lucide-react";
export function Mark({ small = false }: { small?: boolean }) {
  return (
    <span className={"brand-mark " + (small ? "small" : "")}>
      <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path
          d="M23 8H12a5 5 0 0 0-5 5v10m0 0 6-6m-6 6 6 1M19 22h5V10"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
export function Badge({
  children,
  tone = "",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={"pill " + tone}>{children}</span>;
}
export function Panel({
  children,
  className = "",
  ...rest
}: HTMLAttributes<HTMLElement> & {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={"panel " + className} {...rest}>
      {children}
    </section>
  );
}
export function Empty({
  title,
  children,
  icon,
}: {
  title: string;
  children: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="empty-view">
      <div className="empty-icon">{icon || <Radio size={22} />}</div>
      <h3>{title}</h3>
      <div className="empty-body">{children}</div>
    </div>
  );
}
export function Waveform({
  active = false,
  tall = false,
}: {
  active?: boolean;
  tall?: boolean;
}) {
  return (
    <div
      className={"waveform " + (active ? "active " : "") + (tall ? "tall" : "")}
      aria-hidden="true"
    >
      {Array.from({ length: 38 }, (_, index) => (
        <i
          key={index}
          style={{
            height: 8 + ((index * 13 + 11) % 39) + "px",
            animationDelay: -(index % 9) / 8 + "s",
          }}
        />
      ))}
    </div>
  );
}
export function Metric({
  label,
  value,
  unit,
  note,
  icon,
}: {
  label: string;
  value: string | number;
  unit?: string;
  note: string;
  icon: ReactNode;
}) {
  return (
    <Panel className="metric">
      <div className="metric-label">
        {label}
        <span>{icon}</span>
      </div>
      <div className="metric-value">
        {value}
        <small>{unit}</small>
      </div>
      <div className="metric-note">{note}</div>
    </Panel>
  );
}
export function SectionHeading({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="section-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
      </div>
      {children && <div className="heading-actions">{children}</div>}
    </div>
  );
}
export function MiniLabel({ children }: { children: ReactNode }) {
  return <span className="mini-label">{children}</span>;
}
export function ResourceLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a className="resource-link" target="_blank" rel="noreferrer" href={href}>
      <Sparkles size={14} />
      {children}
      <ArrowUpRight size={15} />
    </a>
  );
}
