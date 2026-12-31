import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

vi.mock("../lib/api", () => ({
  PackagesAPI: { list: vi.fn() },
  BookingsAPI: { create: vi.fn() },
}));
vi.mock("../context/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("sweetalert2", () => ({ default: { fire: vi.fn().mockResolvedValue({ isConfirmed: false }) } }));

import Swal from "sweetalert2";
import { PackagesAPI, BookingsAPI } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import BookingForm from "./BookingForm";

async function fillAndSubmit() {
  await screen.findByRole("option", { name: "Sajek Valley" });
  await userEvent.type(screen.getByPlaceholderText("Your Name"), "Ada");
  await userEvent.type(screen.getByPlaceholderText("Your Email"), "ada@test.com");
  const date = document.querySelector('input[type="date"]');
  await userEvent.type(date, "2030-06-15");
  await userEvent.click(screen.getByRole("button", { name: "Book Now" }));
}

describe("BookingForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    PackagesAPI.list.mockResolvedValue([{ _id: "p1", title: "Sajek Valley" }]);
    useAuth.mockReturnValue({ currentUser: { uid: "u1" }, profile: null });
  });

  const renderIt = () => render(<MemoryRouter><BookingForm /></MemoryRouter>);

  test("sends the booking with the chosen package, date and guests", async () => {
    BookingsAPI.create.mockResolvedValue({ _id: "b1" });
    renderIt();
    await fillAndSubmit();
    await waitFor(() => expect(BookingsAPI.create).toHaveBeenCalled());
    expect(BookingsAPI.create).toHaveBeenCalledWith({
      packageId: "p1", name: "Ada", email: "ada@test.com", date: "2030-06-15", guests: 1,
    });
    await waitFor(() => expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({ icon: "success" })));
  });

  test("shows the server's 'fully booked' message instead of a generic error", async () => {
    BookingsAPI.create.mockRejectedValue({
      response: { status: 409, data: { code: "FULLY_BOOKED", message: "Only 1 seat left on that date." } },
    });
    renderIt();
    await fillAndSubmit();
    await waitFor(() =>
      expect(Swal.fire).toHaveBeenCalledWith(
        expect.objectContaining({ icon: "error", title: "Booking failed", text: "Only 1 seat left on that date." })
      )
    );
  });

  test("asks anonymous visitors to log in and does not call the API", async () => {
    useAuth.mockReturnValue({ currentUser: null, profile: null });
    renderIt();
    await fillAndSubmit();
    await waitFor(() => expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({ title: "Please login first" })));
    expect(BookingsAPI.create).not.toHaveBeenCalled();
  });
});
