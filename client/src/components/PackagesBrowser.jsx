import { useEffect, useState } from "react";
import { PackagesAPI } from "../lib/api";
import useDebouncedValue from "../hooks/useDebouncedValue";
import PackageCard from "./PackageCard";
import Pagination from "./Pagination";

export const PAGE_SIZE = 9;

// Public Packages page: search, price and date filters, sorting and server-side pagination.
export default function PackagesBrowser({ title = "All Packages" }) {
  const [q, setQ] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [from, setFrom] = useState(""); // date the package was added
  const [to, setTo] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);

  const dq = useDebouncedValue(q);
  const dMin = useDebouncedValue(minPrice);
  const dMax = useDebouncedValue(maxPrice);

  const [result, setResult] = useState({ items: [], total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const params = { skip: (page - 1) * PAGE_SIZE, limit: PAGE_SIZE, sort };
    if (dq.trim()) params.q = dq.trim();
    if (dMin !== "") params.minPrice = dMin;
    if (dMax !== "") params.maxPrice = dMax;
    if (from) params.from = from;
    if (to) params.to = to;

    setLoading(true);
    setError("");
    PackagesAPI.list(params)
      .then((res) => {
        if (active) setResult(res);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || "Couldn't load packages. Please try again.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dq, dMin, dMax, from, to, sort, page]);

  // Any filter change goes back to the first page.
  const onFilter = (setter) => (e) => {
    setter(e.target.value);
    setPage(1);
  };

  function clearFilters() {
    setQ("");
    setMinPrice("");
    setMaxPrice("");
    setFrom("");
    setTo("");
    setSort("newest");
    setPage(1);
  }

  return (
    <section className="section-pad">
      <div className="container mx-auto px-4 md:px-8">
        <div className="text-center mb-8">
          <span className="eyebrow justify-center">Our Latest Package</span>
          <h2 className="section-title">{title}</h2>
        </div>

        <form
          role="search"
          onSubmit={(e) => e.preventDefault()}
          className="grid gap-3 md:grid-cols-[2fr_1fr_1fr_1fr_auto] mb-8 items-end"
        >
          <input
            type="search"
            aria-label="Search packages"
            placeholder="Search destination, title or tag"
            value={q}
            onChange={onFilter(setQ)}
            className="input input-bordered w-full"
          />
          <input
            type="number"
            min={0}
            aria-label="Minimum price"
            placeholder="Min price"
            value={minPrice}
            onChange={onFilter(setMinPrice)}
            className="input input-bordered w-full"
          />
          <input
            type="number"
            min={0}
            aria-label="Maximum price"
            placeholder="Max price"
            value={maxPrice}
            onChange={onFilter(setMaxPrice)}
            className="input input-bordered w-full"
          />
          <select aria-label="Sort by" value={sort} onChange={onFilter(setSort)} className="select select-bordered w-full">
            <option value="newest">Newest</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
          </select>
          <button type="button" onClick={clearFilters} className="btn btn-ghost">
            Clear
          </button>
          <div className="flex flex-wrap gap-3 md:col-span-full">
            <label className="flex items-center gap-2 whitespace-nowrap text-sm text-base-content/60">
              Added from
              <input
                type="date"
                value={from}
                max={to || undefined}
                onChange={onFilter(setFrom)}
                className="input input-bordered input-sm w-40"
              />
            </label>
            <label className="flex items-center gap-2 whitespace-nowrap text-sm text-base-content/60">
              Added to
              <input
                type="date"
                value={to}
                min={from || undefined}
                onChange={onFilter(setTo)}
                className="input input-bordered input-sm w-40"
              />
            </label>
          </div>
        </form>

        {loading ? (
          <p className="text-center text-base-content/50">Loading packages...</p>
        ) : error ? (
          <p role="alert" className="text-center text-error">
            {error}
          </p>
        ) : result.items.length === 0 ? (
          <p className="text-center text-base-content/60">No packages match your search.</p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {result.items.map((p) => (
              <PackageCard key={p._id} pkg={p} />
            ))}
          </div>
        )}

        {!loading && !error && (
          <Pagination page={page} pages={result.pages} total={result.total} onChange={setPage} />
        )}
      </div>
    </section>
  );
}
