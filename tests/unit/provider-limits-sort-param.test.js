// Quota page server-side sort toggle (expiring-first vs A-Z name order).
// Warm Relay v2 rebuild: the pure request builder/toggle moved from
// ProviderLimits/index.js into quota/quotaUtils.js; the "expiring" server
// sort param on /api/providers/client is unchanged (src/app/api/providers/client/route.js).
import { describe, expect, it, vi } from "vitest";
import { fetchConnectionsPage, toggleExpiringSort } from "@/app/(dashboard)/dashboard/quota/quotaUtils.js";

const request = { page: 1, pageSize: 200 };

function successfulFetch() {
  return vi.fn().mockResolvedValue({
    ok: true,
    json: vi.fn().mockResolvedValue({ connections: [] }),
  });
}

describe("Quota server sort", () => {
  it("requests expiring order when expiring-first is on", async () => {
    const fetchMock = successfulFetch();

    await fetchConnectionsPage({ ...request, expiringFirst: true }, fetchMock);

    expect(fetchMock).toHaveBeenCalledOnce();
    const url = new URL(fetchMock.mock.calls[0][0], "http://localhost");
    expect(url.searchParams.get("sort")).toBe("expiring");
  });

  it("requests A-Z name order when expiring-first is off", async () => {
    const fetchMock = successfulFetch();

    await fetchConnectionsPage({ ...request, expiringFirst: false }, fetchMock);

    const url = new URL(fetchMock.mock.calls[0][0], "http://localhost");
    expect(url.searchParams.get("sort")).toBe("name");
  });

  it("resets pagination to page one when toggled", () => {
    const setPage = vi.fn();
    const setExpiringFirst = vi.fn();

    toggleExpiringSort(setPage, setExpiringFirst);

    expect(setPage).toHaveBeenCalledWith(1);
    expect(setExpiringFirst).toHaveBeenCalledOnce();
    expect(setExpiringFirst.mock.calls[0][0](false)).toBe(true);
  });
});
