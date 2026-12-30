"use client";

import { useCallback, useEffect, useState } from "react";
import type { DispatchBoard } from "@/dispatch/board";
import {
  fleetStatusLine,
  formatEta,
  formatEventTime,
  formatServiceTime,
  formatWindow,
} from "@/dispatch/format";
import { isFinal } from "@/deliveries/orders/lifecycle";
import { WaybillTicket } from "./WaybillTicket";
import { OPTIMIZING, requestOptimize, type OptimizeNotice } from "./optimize-answer";
import { DISPATCHING, requestFleetDispatch } from "./fleet-answer";
import {
  ADDING,
  EMPTY_INTAKE,
  MAX_SERVICE_MINUTES,
  buildIntakeBody,
  requestAddDelivery,
  type IntakeFields,
} from "./intake-form";

const LABEL = "text-[10px] uppercase tracking-widest text-[#64748b]";

const FIELD =
  "min-w-0 rounded border border-[#1e293b] bg-black/20 px-3 py-1.5 text-sm placeholder:text-[#475569] focus:border-[#38bdf8] focus:outline-none";

const NOTICE_COLOUR: Record<OptimizeNotice["tone"], string> = {
  pending: "text-[#94a3b8]",
  ok: "text-[#22c55e]",
  error: "text-[#f87171]",
};

export function DispatchPanel() {
  const [board, setBoard] = useState<DispatchBoard | null>(null);
  const [intake, setIntake] = useState<IntakeFields>(EMPTY_INTAKE);
  // The latest Add delivery outcome: what was added, or why it was refused.
  const [addNotice, setAddNotice] = useState<OptimizeNotice | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  // The latest Optimize outcome per van, shown under its row until the next press.
  const [notices, setNotices] = useState<Record<string, OptimizeNotice>>({});
  // The latest "Dispatch fleet" outcome, including any vans it could not route.
  const [fleetNotice, setFleetNotice] = useState<OptimizeNotice | null>(null);

  // The assign target: the explicitly picked vehicle, else the first one.
  // Derived (not synced via an effect) so there's no cascading setState.
  const selectedVehicle = picked ?? board?.vehicles[0]?.id ?? null;

  const refresh = useCallback(async () => {
    const res = await fetch("/api/dispatch");
    if (res.ok) setBoard(await res.json());
  }, []);

  // Initial load + refresh when a route or stop changes (not on every position
  // ping, which fires ~1/s and would hammer the endpoint). setState happens in
  // the async callback / event listeners, after await — never synchronously.
  useEffect(() => {
    void (async () => {
      await refresh();
    })();
    const es = new EventSource("/api/stream");
    es.addEventListener("route_updated", () => refresh());
    es.addEventListener("stop_status", () => refresh());
    return () => es.close();
  }, [refresh]);

  const setField = (field: keyof IntakeFields) => (value: string) =>
    setIntake((f) => ({ ...f, [field]: value }));

  const addDelivery = useCallback(async () => {
    if (!intake.address.trim()) return;
    const built = buildIntakeBody(intake);
    if (!built.ok) {
      setAddNotice({ tone: "error", text: built.error });
      return;
    }
    setAddNotice(ADDING);
    const notice = await requestAddDelivery(built.body);
    setAddNotice(notice);
    // Keep what was typed when the stop is refused, so it can be corrected.
    if (notice.tone === "ok") setIntake(EMPTY_INTAKE);
    refresh();
  }, [intake, refresh]);

  const optimize = useCallback(
    async (vehicleId: string) => {
      setNotices((n) => ({ ...n, [vehicleId]: OPTIMIZING }));
      const notice = await requestOptimize(vehicleId);
      setNotices((n) => ({ ...n, [vehicleId]: notice }));
      refresh();
    },
    [refresh],
  );

  const dispatchFleet = useCallback(async () => {
    setFleetNotice(DISPATCHING);
    setFleetNotice(await requestFleetDispatch());
    refresh();
  }, [refresh]);

  const assign = useCallback(
    async (deliveryId: string, vehicleId: string) => {
      await fetch(`/api/deliveries/${deliveryId}/assign`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ vehicleId }),
      });
      refresh();
    },
    [refresh],
  );

  const unassign = useCallback(
    async (deliveryId: string) => {
      await fetch(`/api/deliveries/${deliveryId}/unassign`, { method: "POST" });
      refresh();
    },
    [refresh],
  );

  return (
    <aside className="absolute inset-y-0 left-0 z-10 flex w-[380px] flex-col gap-4 overflow-y-auto border-r border-[#1e293b] bg-[#0b1220]/85 p-5 text-[#e2e8f0] backdrop-blur-md">
      <header>
        <h1 className="font-mono text-lg tracking-tight">DISPATCH</h1>
        <p className={LABEL}>
          {board ? fleetStatusLine(board.vehicles) : "connecting…"}
        </p>
      </header>

      <section className="flex flex-col gap-2">
        <label className={LABEL} htmlFor="addr">Add delivery</label>
        <div className="flex gap-2">
          <input
            id="addr"
            value={intake.address}
            onChange={(e) => setField("address")(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addDelivery()}
            placeholder="Address"
            className={`flex-1 ${FIELD}`}
          />
          <button
            onClick={addDelivery}
            disabled={addNotice?.tone === "pending"}
            className="rounded bg-[#38bdf8] px-3 py-1.5 text-xs font-medium text-[#0b1220] hover:bg-[#7dd3fc] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8] disabled:opacity-50"
          >
            Add
          </button>
        </div>
        <div className="flex items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className={LABEL}>Window from</span>
            <input
              type="time"
              aria-label="Window from"
              value={intake.windowStart}
              onChange={(e) => setField("windowStart")(e.target.value)}
              className={`w-[96px] ${FIELD}`}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={LABEL}>to</span>
            <input
              type="time"
              aria-label="Window to"
              value={intake.windowEnd}
              onChange={(e) => setField("windowEnd")(e.target.value)}
              className={`w-[96px] ${FIELD}`}
            />
          </label>
          <label className="flex flex-1 flex-col gap-1">
            <span className={LABEL}>Min on site</span>
            <input
              type="number"
              min={0}
              max={MAX_SERVICE_MINUTES}
              step={1}
              inputMode="numeric"
              aria-label="Minutes on site"
              value={intake.serviceMinutes}
              onChange={(e) => setField("serviceMinutes")(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addDelivery()}
              placeholder="0"
              className={`w-full ${FIELD}`}
            />
          </label>
        </div>
        <p role="status" className={`text-xs ${addNotice ? NOTICE_COLOUR[addNotice.tone] : "hidden"}`}>
          {addNotice?.text}
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <p className={LABEL}>Unassigned · {board?.unassigned.length ?? 0}</p>
          {board && board.unassigned.length > 0 && (
            <button
              onClick={dispatchFleet}
              disabled={fleetNotice?.tone === "pending"}
              className="rounded bg-[#38bdf8] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#0b1220] hover:bg-[#7dd3fc] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8] disabled:opacity-50"
            >
              Dispatch fleet
            </button>
          )}
        </div>
        <p role="status" className={`text-xs ${fleetNotice ? NOTICE_COLOUR[fleetNotice.tone] : "hidden"}`}>
          {fleetNotice?.text}
        </p>
        {board && board.unassigned.length === 0 ? (
          <p className="text-xs text-[#475569]">No unassigned deliveries. Add one above.</p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {board?.unassigned.map((d) => (
              <WaybillTicket
                key={d.id}
                address={d.address}
                status="unassigned"
                timeWindow={formatWindow(d.timeWindowStart, d.timeWindowEnd)}
                service={formatServiceTime(d.serviceDuration)}
                actionLabel={selectedVehicle ? "Assign" : undefined}
                onAction={
                  selectedVehicle ? () => assign(d.id, selectedVehicle) : undefined
                }
              />
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <p className={LABEL}>Fleet</p>
        {board?.vehicles.map((v) => (
          <div key={v.id} className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${v.status === "en_route" ? "motion-safe:animate-pulse" : ""}`}
                style={{ backgroundColor: v.status === "en_route" ? "#f59e0b" : v.status === "offline" ? "#475569" : "#64748b" }}
                aria-hidden
              />
              <button
                onClick={() => setPicked(v.id)}
                className={`flex-1 text-left font-mono text-sm ${selectedVehicle === v.id ? "text-[#38bdf8]" : "text-[#e2e8f0]"}`}
              >
                {v.label}
                {selectedVehicle === v.id && (
                  <span className="ml-2 text-[10px] uppercase tracking-wider text-[#38bdf8]">target</span>
                )}
              </button>
              <span className={LABEL}>{v.stops.length} stops</span>
              <button
                onClick={() => optimize(v.id)}
                disabled={notices[v.id]?.tone === "pending"}
                className="rounded border border-[#1e293b] px-2 py-0.5 text-[10px] uppercase tracking-wider text-[#94a3b8] hover:border-[#38bdf8] hover:text-[#38bdf8] focus:outline-none focus-visible:ring-1 focus-visible:ring-[#38bdf8] disabled:opacity-50"
              >
                Optimize
              </button>
            </div>
            <p role="status" className={`pl-4 text-xs ${notices[v.id] ? NOTICE_COLOUR[notices[v.id].tone] : "hidden"}`}>
              {notices[v.id]?.text}
            </p>
            <div className="flex flex-col gap-1 pl-4">
              {v.stops.length === 0 ? (
                <p className="text-xs text-[#475569]">No stops assigned.</p>
              ) : (
                v.stops.map((s) => (
                  <WaybillTicket
                    key={s.id}
                    address={s.address}
                    status={s.status}
                    sequence={s.sequence}
                    eta={formatEta(s.eta)}
                    timeWindow={formatWindow(s.timeWindowStart, s.timeWindowEnd)}
                    service={formatServiceTime(s.serviceDuration)}
                    actionLabel="Unassign"
                    onAction={isFinal(s.status) ? undefined : () => unassign(s.id)}
                  />
                ))
              )}
            </div>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-2">
        <p className={LABEL}>Activity</p>
        {board && board.events.length === 0 ? (
          <p className="text-xs text-[#475569]">No activity yet.</p>
        ) : (
          <div className="flex flex-col gap-1">
            {board?.events.map((e) => (
              <div key={e.id} className="flex items-baseline gap-2 font-mono text-xs">
                <span className="text-[#475569]">{formatEventTime(e.createdAt)}</span>
                <span className="text-[#38bdf8]">{e.type}</span>
                <span className="min-w-0 flex-1 truncate text-[#94a3b8]">
                  {e.detail ?? e.actor}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </aside>
  );
}
