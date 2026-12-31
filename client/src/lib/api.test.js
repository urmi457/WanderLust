import { describe, test, expect, vi, beforeEach } from "vitest";

const getIdToken = vi.fn();
vi.mock("../firebase", () => ({ auth: { currentUser: { getIdToken: (...a) => getIdToken(...a) } } }));

import { AxiosError } from "axios";
import api from "./api";

// Replace the network with a scripted adapter and record what was sent.
function script(...responses) {
  const sent = [];
  api.defaults.adapter = async (config) => {
    sent.push({ auth: config.headers.Authorization, url: config.url });
    const r = responses.shift();
    const response = { status: r.status, statusText: "", headers: {}, config, data: r.data };
    if (r.status >= 400) throw new AxiosError("fail", "ERR", config, null, response);
    return response;
  };
  return sent;
}

describe("api client token handling", () => {
  beforeEach(() => {
    getIdToken.mockReset();
    getIdToken.mockResolvedValue("cached-token");
  });

  test("attaches the Firebase ID token to requests", async () => {
    const sent = script({ status: 200, data: { ok: true } });
    await api.get("/anything");
    expect(sent[0].auth).toBe("Bearer cached-token");
  });

  test("on auth/token-expired it forces a refresh and retries once", async () => {
    // like Firebase: a forced refresh replaces the cached token
    let current = "stale-token";
    getIdToken.mockImplementation(async (force) => {
      if (force) current = "fresh-token";
      return current;
    });
    const sent = script(
      { status: 401, data: { code: "auth/token-expired" } },
      { status: 200, data: { ok: true } }
    );
    const res = await api.get("/bookings/mine");
    expect(res.data).toEqual({ ok: true });
    expect(sent).toHaveLength(2);
    expect(sent[0].auth).toBe("Bearer stale-token");
    expect(sent[1].auth).toBe("Bearer fresh-token");
  });

  test("does not retry forever: a second 401 is surfaced", async () => {
    const sent = script(
      { status: 401, data: { code: "auth/token-expired" } },
      { status: 401, data: { code: "auth/token-expired" } }
    );
    await expect(api.get("/x")).rejects.toMatchObject({ response: { status: 401 } });
    expect(sent).toHaveLength(2);
  });

  test("other 401s and other errors are not retried", async () => {
    const sent = script({ status: 401, data: { code: "auth/invalid-token" } });
    await expect(api.get("/x")).rejects.toMatchObject({ response: { status: 401 } });
    expect(sent).toHaveLength(1);

    const sent2 = script({ status: 409, data: { code: "FULLY_BOOKED" } });
    await expect(api.post("/bookings", {})).rejects.toMatchObject({ response: { status: 409 } });
    expect(sent2).toHaveLength(1);
  });
});
