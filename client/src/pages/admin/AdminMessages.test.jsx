import { test, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("../../lib/api", () => ({ MessagesAPI: { list: vi.fn() } }));

import { MessagesAPI } from "../../lib/api";
import AdminMessages from "./AdminMessages";

test("admin messages: the date range is sent to the API", async () => {
  MessagesAPI.list.mockResolvedValue({ items: [], total: 0, pages: 1 });
  render(<AdminMessages />);
  await screen.findByText("No messages yet.");

  fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-01-01" } });
  fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-01-31" } });
  await waitFor(() =>
    expect(MessagesAPI.list.mock.calls.at(-1)[0]).toMatchObject({ from: "2026-01-01", to: "2026-01-31", skip: 0 })
  );
});
