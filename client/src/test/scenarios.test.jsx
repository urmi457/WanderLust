// Browser side of the manual scenarios in the project report (section 6.1,
// Table 3). Scenario 5 (login prompt) is in components/BookingForm.test.jsx.
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";

vi.mock("../context/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../lib/api", () => {
  const down = () => Promise.reject(new Error("Network Error")); // backend stopped
  const list = { list: down };
  return {
    PackagesAPI: list, GuidesAPI: list, TeamAPI: list, BlogsAPI: list, ServicesAPI: list, TestimonialsAPI: list,
    BookingsAPI: { create: down }, SettingsAPI: { get: down },
  };
});

import { useAuth } from "../context/AuthContext";
import { AdminRoute } from "../components/RouteGuards";
import Navbar from "../components/Navbar";
import Home from "../pages/Home";

const visitor = { currentUser: null, profile: null, isAdmin: false, logout: vi.fn() };
const user = { ...visitor, currentUser: { uid: "u1" }, profile: { name: "User", role: "user" } };
const admin = { ...user, profile: { name: "Admin", role: "admin" }, isAdmin: true };

const openAdmin = () =>
  render(
    <MemoryRouter initialEntries={["/admin"]}>
      <Routes>
        <Route path="/" element={<p>home page</p>} />
        <Route path="/login" element={<p>login page</p>} />
        <Route path="/admin" element={<AdminRoute><p>admin dashboard</p></AdminRoute>} />
      </Routes>
    </MemoryRouter>
  );

describe("report scenarios (browser)", () => {
  beforeEach(() => useAuth.mockReturnValue(visitor));

  test("Scenario 2: the Admin link is visible to admins only", () => {
    useAuth.mockReturnValue(user);
    const { unmount } = render(<MemoryRouter><Navbar /></MemoryRouter>);
    expect(screen.queryByText("Admin Dashboard")).not.toBeInTheDocument();
    unmount();
    useAuth.mockReturnValue(admin);
    render(<MemoryRouter><Navbar /></MemoryRouter>);
    expect(screen.getByText("Admin Dashboard")).toBeInTheDocument();
  });

  test("Scenario 3: /admin sends visitors to login and non-admins home; admins get in", () => {
    const first = openAdmin();
    expect(screen.getByText("login page")).toBeInTheDocument();
    first.unmount();

    useAuth.mockReturnValue(user);
    const second = openAdmin();
    expect(screen.getByText("home page")).toBeInTheDocument();
    expect(screen.queryByText("admin dashboard")).not.toBeInTheDocument();
    second.unmount();

    useAuth.mockReturnValue(admin);
    openAdmin();
    expect(screen.getByText("admin dashboard")).toBeInTheDocument();
  });

  test("Scenario 7: with the backend stopped, Home shows the static fallback content", async () => {
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(await screen.findByText("Nilo Ahmed")).toBeInTheDocument(); // guide
    expect(await screen.findByText("Umme Mahria Hasan")).toBeInTheDocument(); // team
    expect((await screen.findAllByText("Sajek Valley")).length).toBeGreaterThan(0); // package
  });
});
