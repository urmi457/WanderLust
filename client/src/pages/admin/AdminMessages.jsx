import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import { FiTrash2 } from "react-icons/fi";
import { MessagesAPI } from "../../lib/api";
import Pagination from "../../components/Pagination";
import useDebouncedValue from "../../hooks/useDebouncedValue";

const PAGE_SIZE = 10;

export default function AdminMessages() {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, pages: 1 });
  const [search, setSearch] = useState("");
  const [read, setRead] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const dSearch = useDebouncedValue(search);

  async function load() {
    setLoading(true);
    try {
      const params = { skip: (page - 1) * PAGE_SIZE, limit: PAGE_SIZE };
      if (dSearch.trim()) params.q = dSearch.trim();
      if (read) params.read = read;
      if (from) params.from = from;
      if (to) params.to = to;
      const res = await MessagesAPI.list(params);
      setMessages(res.items);
      setMeta({ total: res.total, pages: res.pages });
      if (res.items.length === 0 && page > 1 && res.total > 0) setPage(Math.min(page - 1, res.pages));
    } catch (err) {
      Swal.fire({ icon: "error", title: "Couldn't load messages", text: err.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, dSearch, read, from, to]);

  const onFilter = (setter) => (e) => {
    setter(e.target.value);
    setPage(1);
  };

  async function toggleRead(m) {
    try {
      await MessagesAPI.update(m._id, { read: !m.read });
      load();
    } catch (err) {
      Swal.fire({ icon: "error", title: "Update failed", text: err.message });
    }
  }

  async function handleDelete(id) {
    const result = await Swal.fire({
      icon: "warning",
      title: "Delete this message?",
      showCancelButton: true,
      confirmButtonText: "Delete",
      confirmButtonColor: "#d33",
    });
    if (!result.isConfirmed) return;
    try {
      await MessagesAPI.remove(id);
      Swal.fire({ icon: "success", title: "Deleted", timer: 1200, showConfirmButton: false });
      load();
    } catch (err) {
      Swal.fire({ icon: "error", title: "Delete failed", text: err.message });
    }
  }

  return (
    <div>
      <h2 className="font-display text-xl font-bold text-primary mb-4">Contact Messages</h2>

      <div className="flex flex-wrap gap-2 mb-4 items-end">
        <input
          type="search"
          aria-label="Search messages"
          placeholder="Search messages..."
          value={search}
          onChange={onFilter(setSearch)}
          className="input input-bordered input-sm w-64"
        />
        <select aria-label="Read status" value={read} onChange={onFilter(setRead)} className="select select-bordered select-sm">
          <option value="">All</option>
          <option value="false">Unread</option>
          <option value="true">Read</option>
        </select>
        <label className="text-xs text-base-content/60">
          From
          <input type="date" value={from} onChange={onFilter(setFrom)} className="input input-bordered input-sm ml-1" />
        </label>
        <label className="text-xs text-base-content/60">
          To
          <input type="date" value={to} onChange={onFilter(setTo)} className="input input-bordered input-sm ml-1" />
        </label>
      </div>

      {loading ? (
        <p className="text-base-content/50">Loading...</p>
      ) : messages.length === 0 ? (
        <p className="text-base-content/50">No messages yet.</p>
      ) : (
        <div className="space-y-3">
          {messages.map((m) => (
            <div
              key={m._id}
              className={`bg-white border rounded-box p-4 ${m.read ? "border-base-300" : "border-secondary"}`}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-primary">
                    {m.name} <span className="text-xs text-base-content/50 font-normal">({m.email})</span>
                  </p>
                  {m.phone && <p className="text-xs text-base-content/50">{m.phone}</p>}
                </div>
                <div className="flex gap-2 shrink-0">
                  <button onClick={() => toggleRead(m)} className="btn btn-xs btn-outline">
                    Mark {m.read ? "Unread" : "Read"}
                  </button>
                  <button onClick={() => handleDelete(m._id)} className="btn btn-xs btn-outline btn-error gap-1">
                    <FiTrash2 size={12} /> Delete
                  </button>
                </div>
              </div>
              <p className="text-sm text-base-content/70 mt-2">{m.message}</p>
              <p className="text-xs text-base-content/40 mt-1">{new Date(m.createdAt).toLocaleString()}</p>
            </div>
          ))}
        </div>
      )}
      {!loading && <Pagination page={page} pages={meta.pages} total={meta.total} onChange={setPage} />}
    </div>
  );
}
