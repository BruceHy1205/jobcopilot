import type { ButtonHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  ...rest
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors ' +
    'disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 ' +
    'focus-visible:outline-offset-2 focus-visible:outline-accent-500';
  const sizes = { sm: 'h-7 px-2.5 text-[12px]', md: 'h-9 px-3.5 text-[13px]' };
  const variants = {
    primary: 'bg-accent-600 text-white hover:bg-accent-700',
    secondary:
      'bg-ink-100 text-ink-700 hover:bg-ink-200 dark:bg-ink-800 dark:text-ink-200 dark:hover:bg-ink-700',
    ghost: 'text-ink-500 hover:bg-ink-100 dark:text-ink-400 dark:hover:bg-ink-800',
    danger: 'bg-bad-100 text-bad-700 hover:bg-bad-100/80 dark:bg-bad-700/20 dark:text-bad-500',
  };
  return <button className={cx(base, sizes[size], variants[variant], className)} {...rest} />;
}

export function Textarea({
  className,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cx(
        'w-full resize-y rounded-md border border-ink-200 bg-white px-2.5 py-2 text-[13px]',
        'placeholder:text-ink-400 focus:border-accent-500 focus:outline-none',
        'dark:border-ink-700 dark:bg-ink-900 dark:text-ink-100',
        className,
      )}
      {...rest}
    />
  );
}

export function Input({
  className,
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cx(
        'w-full rounded-md border border-ink-200 bg-white px-2.5 py-1.5 text-[13px]',
        'placeholder:text-ink-400 focus:border-accent-500 focus:outline-none',
        'dark:border-ink-700 dark:bg-ink-900 dark:text-ink-100',
        className,
      )}
      {...rest}
    />
  );
}

export function Card({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        'rounded-lg border border-ink-200 bg-white p-3 dark:border-ink-800 dark:bg-ink-900',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-2">
      <h2 className="text-[12px] font-semibold tracking-wide text-ink-500 uppercase dark:text-ink-400">
        {children}
      </h2>
      {hint ? <span className="text-[11px] text-ink-400">{hint}</span> : null}
    </div>
  );
}

type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'accent';

const toneClasses: Record<Tone, string> = {
  neutral: 'bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300',
  good: 'bg-good-100 text-good-700 dark:bg-good-700/20 dark:text-good-500',
  warn: 'bg-warn-100 text-warn-700 dark:bg-warn-700/20 dark:text-warn-500',
  bad: 'bg-bad-100 text-bad-700 dark:bg-bad-700/20 dark:text-bad-500',
  accent: 'bg-accent-100 text-accent-700 dark:bg-accent-700/25 dark:text-accent-300',
};

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: Tone }) {
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[11px] font-medium',
        toneClasses[tone],
      )}
    >
      {children}
    </span>
  );
}

export function Callout({
  tone = 'neutral',
  title,
  children,
}: {
  tone?: Tone;
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className={cx('rounded-md px-3 py-2 text-[12px]', toneClasses[tone])}>
      {title ? <div className="mb-0.5 font-semibold">{title}</div> : null}
      <div className="leading-relaxed">{children}</div>
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cx(
        'inline-block size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent',
        className,
      )}
      aria-hidden
    />
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-4 py-10 text-center">
      <p className="text-[13px] font-medium text-ink-600 dark:text-ink-300">{title}</p>
      {children ? (
        <p className="mx-auto mt-1.5 max-w-[34ch] text-[12px] text-ink-400">{children}</p>
      ) : null}
    </div>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: ReadonlyArray<{ id: T; label: string }>;
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <nav className="flex gap-0.5 overflow-x-auto border-b border-ink-200 dark:border-ink-800">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          className={cx(
            '-mb-px shrink-0 border-b-2 px-2.5 py-1.5 text-[12px] font-medium transition-colors',
            value === tab.id
              ? 'border-accent-600 text-accent-700 dark:text-accent-300'
              : 'border-transparent text-ink-400 hover:text-ink-600 dark:hover:text-ink-200',
          )}
        >
          {tab.label}
        </button>
      ))}
    </nav>
  );
}
