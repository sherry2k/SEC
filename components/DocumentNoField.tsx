// Edit-mode field for correcting a document's reference number. The API
// rejects a number already used by another document of the same type.
export default function DocumentNoField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-[var(--sec-ink)]">Reference no.</label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={60}
        required
        className="w-full rounded-md border border-[var(--sec-line)] bg-white px-3 py-2.5 font-mono text-sm text-[var(--sec-ink)] outline-none transition-colors focus:border-[var(--sec-blue)]"
      />
      <p className="mt-1 text-xs text-[var(--sec-muted)]">Must be unique. Changing it updates the number everywhere this document appears.</p>
    </div>
  );
}
