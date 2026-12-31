import { describe, test, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

vi.mock("../lib/api", () => ({ PackagesAPI: { list: vi.fn() } }));

import { PackagesAPI } from "../lib/api";
import PackagesBrowser, { PAGE_SIZE } from "./PackagesBrowser";

const pkg = (n) => ({ _id: `id${n}`, slug: `p${n}`, title: `Package ${n}`, location: "Sylhet", short: "s", days: 3, price: 100 + n, image: "x.jpg" });
const page = (items, extra = {}) => ({ items, total: items.length, page: 1, pages: 1, skip: 0, limit: PAGE_SIZE, ...extra });
const renderIt = () => render(<MemoryRouter><PackagesBrowser /></MemoryRouter>);
const lastParams = () => PackagesAPI.list.mock.calls.at(-1)[0];

describe("PackagesBrowser", () => {
  beforeEach(() => {
    PackagesAPI.list.mockReset();
    PackagesAPI.list.mockResolvedValue(page([pkg(1), pkg(2)]));
  });

  test("loads the first page with skip/limit and renders the cards", async () => {
    renderIt();
    expect(await screen.findByText("Package 1")).toBeInTheDocument();
    expect(screen.getByText("Package 2")).toBeInTheDocument();
    expect(PackagesAPI.list).toHaveBeenCalledWith({ skip: 0, limit: PAGE_SIZE, sort: "newest" });
  });

  test("typing in search sends one debounced request with q and resets to page 1", async () => {
    renderIt();
    await screen.findByText("Package 1");
    PackagesAPI.list.mockClear();

    await userEvent.type(screen.getByLabelText("Search packages"), "beach");
    await waitFor(() => expect(PackagesAPI.list).toHaveBeenCalled(), { timeout: 3000 });
    expect(PackagesAPI.list).toHaveBeenCalledTimes(1); // not one call per keystroke
    expect(lastParams()).toMatchObject({ q: "beach", skip: 0 });
  });

  test("price filters and sort are sent to the API", async () => {
    renderIt();
    await screen.findByText("Package 1");

    await userEvent.type(screen.getByLabelText("Minimum price"), "100");
    await userEvent.type(screen.getByLabelText("Maximum price"), "250");
    await userEvent.selectOptions(screen.getByLabelText("Sort by"), "price_asc");
    await waitFor(() => expect(lastParams()).toMatchObject({ minPrice: "100", maxPrice: "250", sort: "price_asc" }), { timeout: 3000 });
  });

  test("date range is sent to the API and Clear removes it", async () => {
    renderIt();
    await screen.findByText("Package 1");

    fireEvent.change(screen.getByLabelText("Added from"), { target: { value: "2026-01-01" } });
    fireEvent.change(screen.getByLabelText("Added to"), { target: { value: "2026-01-31" } });
    await waitFor(() => expect(lastParams()).toMatchObject({ from: "2026-01-01", to: "2026-01-31", skip: 0 }));

    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(lastParams()).toEqual({ skip: 0, limit: PAGE_SIZE, sort: "newest" }));
  });

  test("Next page asks for the next skip offset", async () => {
    PackagesAPI.list.mockResolvedValue(page([pkg(1)], { total: 20, pages: 3 }));
    renderIt();
    await screen.findByText("Package 1");

    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(lastParams()).toMatchObject({ skip: PAGE_SIZE, limit: PAGE_SIZE }));
  });

  test("shows an empty state", async () => {
    PackagesAPI.list.mockResolvedValue(page([], { total: 0 }));
    renderIt();
    expect(await screen.findByText(/No packages match/i)).toBeInTheDocument();
  });

  test("shows the server error message when loading fails", async () => {
    PackagesAPI.list.mockRejectedValue({ response: { data: { message: "Server exploded" } } });
    renderIt();
    expect(await screen.findByRole("alert")).toHaveTextContent("Server exploded");
  });

  test("Clear resets the filters", async () => {
    renderIt();
    await screen.findByText("Package 1");
    await userEvent.type(screen.getByLabelText("Search packages"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByLabelText("Search packages")).toHaveValue("");
  });
});
