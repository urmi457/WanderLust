// Previous / Next pager. Hidden when there is only one page.
export default function Pagination({ page, pages, total, onChange }) {
  if (!pages || pages <= 1) return null;
  return (
    <nav aria-label="Pagination" className="flex items-center justify-center gap-3 mt-6">
      <button
        type="button"
        className="btn btn-sm btn-outline"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        Previous
      </button>
      <span className="text-sm text-base-content/70">
        Page {page} of {pages}
        {typeof total === "number" ? ` (${total} total)` : ""}
      </span>
      <button
        type="button"
        className="btn btn-sm btn-outline"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}
