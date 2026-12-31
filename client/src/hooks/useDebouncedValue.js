import { useEffect, useState } from "react";

// Returns `value` only after it has stopped changing for `delay` ms, so typing
// in a search box doesn't fire one request per keystroke.
export default function useDebouncedValue(value, delay = 400) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}
