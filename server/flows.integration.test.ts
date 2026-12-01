import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Server } from "node:http";
import { eq, inArray } from "drizzle-orm";
import { DateTime } from "luxon";

const mock = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("./_core/llm.js", () => ({ invokeLLM: mock.invoke }));
// Do not launch asynchronous provider work during API tests.
vi.mock("./safety.js", () => ({ refreshSafety: vi.fn(), runSafety: vi.fn(), previewSafety: vi.fn() }));

const testUrl = process.env.CARECYCLE_TEST_DATABASE_URL;
describe.skipIf(!testUrl)("CareCycle isolated HTTP API flows", () => {
  let server: Server;
  let base: string;
  let care: typeof import("./care.js");
  let schema: typeof import("../drizzle/schema.js");
  let owner: { id: number; cookie: string };
  let helper: { id: number; cookie: string };
  let patientId: number;
  let scanId: number;
  let medicineId: number;
  let fileUrl: string;
  let fileKey: string;
  let shareToken: string;
  const original = { database: process.env.DATABASE_URL, key: process.env.AI_API_KEY, jwt: process.env.JWT_SECRET };

  async function request(path: string, input?: unknown, cookie = "", mutation = false) {
    const payload = JSON.stringify({ json: input ?? null });
    const response = await fetch(`${base}/api/trpc/${path}${mutation ? "" : `?input=${encodeURIComponent(payload)}`}`, {
      method: mutation ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
      ...(mutation ? { body: payload } : {}),
    });
    const body = await response.json();
    return { status: response.status, data: body.result?.data?.json, error: body.error?.json, cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "" };
  }

  beforeAll(async () => {
    const url = new URL(testUrl!);
    if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/carecycle_wellness_test") {
      throw new Error("API integration tests require the isolated local carecycle_wellness_test database.");
    }
    process.env.DATABASE_URL = testUrl;
    process.env.JWT_SECRET = "http-flow-local-fixture-only-secret";
    delete process.env.AI_API_KEY;
    care = await import("./care.js");
    schema = await import("../drizzle/schema.js");
    const { createApiApp } = await import("./_core/app.js");
    server = await new Promise<Server>(resolve => {
      const listener = createApiApp().listen(0, "127.0.0.1", () => resolve(listener));
    });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("HTTP test server did not bind");
    base = `http://127.0.0.1:${address.port}`;
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    for (const name of ["Owner", "Helper"]) {
      const response = await request("auth.signup", { email: `http-${name.toLowerCase()}-${suffix}@example.com`, password: "synthetic-test-password", name: `Fictional ${name}` }, "", true);
      expect(response.status).toBe(200);
      expect(response.cookie).toMatch(/^carecycle_session=/);
      expect(response.data.passwordHash).toBeUndefined();
      if (name === "Owner") owner = { id: response.data.id, cookie: response.cookie };
      else helper = { id: response.data.id, cookie: response.cookie };
    }
    mock.invoke.mockResolvedValue({ choices: [{ message: { content: JSON.stringify({ readable: true, doctorName: "Fictional clinician", prescriptionDate: "", patientNameOnRx: "Fictional patient", notes: "Synthetic fixture — not medical advice", warnings: [], medicines: [{ name: "Fixture medicine", strength: "10 mg", form: "tablet", dosePerIntake: 1, doseUnit: "tablet", frequencyText: "Once daily", suggestedTimes: ["08:00"], durationDays: 0, instructions: "Fixture instruction", purpose: "Not a treatment recommendation", scheduleType: "daily", intervalDays: 1, weekdays: [], maxPerDay: 0 }] }) } }] });
  }, 20_000);

  afterAll(async () => {
    if (care && owner) {
      const d = await care.db();
      if (patientId) await care.deletePatient(owner.id, patientId);
      if (fileKey) await d.delete(schema.files).where(eq(schema.files.key, fileKey));
      await d.delete(schema.users).where(inArray(schema.users.id, [owner.id, helper?.id].filter((id): id is number => typeof id === "number")));
    }
    if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    for (const [key, value] of Object.entries({ DATABASE_URL: original.database, AI_API_KEY: original.key, JWT_SECRET: original.jwt })) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });

  it("authenticates cookies and limits invitation controls to the owner", async () => {
    expect((await request("auth.me", undefined, owner.cookie)).data.id).toBe(owner.id);
    expect((await request("patients.list")).status).toBe(401);
    const created = await request("patients.create", { name: "Fictional HTTP flow patient", age: 60, timezone: "UTC", notes: "Private fixture note" }, owner.cookie, true);
    expect(created.status).toBe(200);
    patientId = created.data.id;
    shareToken = created.data.shareToken;
    expect((await request("patients.get", { patientId }, helper.cookie)).status).toBe(404);
    const invite = await request("members.invite", { patientId, mode: "enable" }, owner.cookie, true);
    expect(invite.status).toBe(200);
    expect((await request("members.join", { token: invite.data.inviteToken }, helper.cookie, true)).data.patientId).toBe(patientId);
    expect((await request("patients.get", { patientId }, helper.cookie)).data.role).toBe("caregiver");
    expect((await request("members.invite", { patientId, mode: "regenerate" }, helper.cookie, true)).status).toBe(403);
    expect((await request("patients.delete", { patientId }, helper.cookie, true)).status).toBe(403);
    await request("members.invite", { patientId, mode: "disable" }, owner.cookie, true);
    expect((await request("members.invitePreview", { token: invite.data.inviteToken })).status).toBe(404);
  });

  it("uploads a mocked prescription but creates no medicine until caregiver review", async () => {
    // A transparent one-pixel image is a transport fixture, never sent to a provider.
    const scan = await request("scans.upload", { patientId, kind: "prescription", fileName: "fictional-prescription.png", mimeType: "image/png", dataBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfQoAAAAASUVORK5CYII=" }, owner.cookie, true);
    expect(scan.status).toBe(200);
    expect(scan.data.status).toBe("done");
    scanId = scan.data.id;
    fileUrl = scan.data.fileUrl;
    fileKey = scan.data.fileKey;
    expect(mock.invoke).toHaveBeenCalledTimes(1);
    expect((await request("meds.list", { patientId }, owner.cookie)).data).toHaveLength(0);
    const reviewed = scan.data.result.medicines[0];
    const time = DateTime.now().toUTC().toFormat("HH:mm");
    const added = await request("meds.bulkCreate", { patientId, items: [{ name: reviewed.name, strength: reviewed.strength, times: [time], dosePerIntake: reviewed.dosePerIntake, doseUnit: reviewed.doseUnit, sourceScanId: scanId, stockQuantity: 2, refillThresholdDays: 5 }] }, owner.cookie, true);
    expect(added.status).toBe(200);
    medicineId = added.data[0].id;
    const archive = await request("scans.get", { patientId, scanId }, helper.cookie);
    expect(archive.data.createdMeds).toHaveLength(1);
    const file = await fetch(base + fileUrl, { headers: { Cookie: helper.cookie } });
    expect(file.status).toBe(200);
    expect(file.headers.get("cache-control")).toContain("no-store");
    expect((await fetch(base + fileUrl)).status).toBe(401);
  });

  it("tracks taken doses and stock without duplicate deductions and projects only public status", async () => {
    const meds = await request("meds.list", { patientId }, owner.cookie);
    const at = DateTime.now().toUTC().startOf("day").set({ hour: Number(meds.data[0].times[0].slice(0, 2)), minute: Number(meds.data[0].times[0].slice(3)) }).toISO()!;
    const input = { patientId, medicationId: medicineId, scheduledFor: at, status: "taken" };
    expect((await request("doses.log", input, helper.cookie, true)).status).toBe(200);
    expect((await request("doses.log", input, helper.cookie, true)).status).toBe(200);
    expect(Number((await request("meds.list", { patientId }, owner.cookie)).data[0].stockQuantity)).toBe(1);
    const status = await request("share.status", { token: shareToken });
    expect(status.status).toBe(200);
    expect(status.data.todayDoses.find((d: { medicationId: number }) => d.medicationId === medicineId).status).toBe("taken");
    expect(status.data.refillNudges.length).toBeGreaterThan(0);
    expect(JSON.stringify(status.data)).not.toContain("Private fixture note");
    await request("doses.log", { ...input, status: "clear" }, owner.cookie, true);
    expect(Number((await request("meds.list", { patientId }, owner.cookie)).data[0].stockQuantity)).toBe(2);
  });

  it("revokes removed caregiver access to APIs and private files, and revokes public status links", async () => {
    await request("members.remove", { patientId, userId: helper.id }, owner.cookie, true);
    expect((await request("patients.get", { patientId }, helper.cookie)).status).toBe(404);
    expect((await request("scans.get", { patientId, scanId }, helper.cookie)).status).toBe(404);
    expect((await fetch(base + fileUrl, { headers: { Cookie: helper.cookie } })).status).toBe(404);
    expect((await fetch(base + fileUrl, { headers: { Cookie: owner.cookie } })).status).toBe(200);
    await request("patients.share", { patientId, mode: "disable" }, owner.cookie, true);
    expect((await request("share.status", { token: shareToken })).status).toBe(404);
    expect((await request("auth.logout", undefined, owner.cookie, true)).cookie).toBe("carecycle_session=");
  });
});
