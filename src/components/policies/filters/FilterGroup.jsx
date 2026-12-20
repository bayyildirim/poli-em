export default function FilterGroup({ title, icon: Icon, children }) {
  return (
    <div className="rounded-xl border border-border/70 bg-background/60 p-2.5 md:p-3">
      <div className="flex items-center gap-1.5 mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {Icon && <Icon className="w-3.5 h-3.5 text-primary" />}
        {title}
      </div>
      <div className="policy-compact-filters grid grid-cols-2 xl:grid-cols-3 gap-2">
        {children}
      </div>
    </div>
  );
}