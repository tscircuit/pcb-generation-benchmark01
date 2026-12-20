import { expect, test } from "bun:test";
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadTscircuit, number } from "../src/evaluation/artifacts";
import { matchTopology } from "../src/evaluation/checks";
import { visibleItem } from "../src/evidence/transcripts";
import { finalCandidate, safe } from "../src/lib/io";

test("safe handles symlinked base directories for new paths and blocks escaping symlink parents", () => {
  const root = mkdtempSync(join(tmpdir(), "pcb-bench-safe-"));
  try {
    const realBase = join(root, "real-run");
    const outsideDir = join(root, "outside");
    const linkBase = join(root, "link-run");
    mkdirSync(realBase, { recursive: true });
    mkdirSync(outsideDir, { recursive: true });
    symlinkSync(realBase, linkBase);
    symlinkSync(outsideDir, join(realBase, "escape"));

    // Non-existent path inside a symlinked base directory must be accepted
    const resolved = safe(linkBase, "artifacts/output.json");
    expect(resolved.endsWith("artifacts/output.json")).toBe(true);

    // Non-existent path traversing through an escaping symlink must be rejected
    expect(() => safe(realBase, "escape/new-file.json")).toThrow(
      "Path escapes run directory",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("finalCandidate rejects empty or self-referential final_attempt values", () => {
  const run = mkdtempSync(join(tmpdir(), "pcb-bench-final-"));
  try {
    writeFileSync(
      join(run, "result.json"),
      JSON.stringify({ final_attempt: "" }),
    );
    expect(finalCandidate(run)).toBeNull();

    writeFileSync(
      join(run, "result.json"),
      JSON.stringify({ final_attempt: "." }),
    );
    expect(finalCandidate(run)).toBeNull();
  } finally {
    rmSync(run, { recursive: true, force: true });
  }
});

test("number parses case-insensitive ohm/ohms and lowercase f/v units", () => {
  expect(number("10k Ohm")).toBe(10000);
  expect(number("100 OHM")).toBe(100);
  expect(number("4.7k ohms")).toBe(4700);
  expect(number("10uf")).toBeCloseTo(1e-5, 12);
  expect(number("3.3v")).toBeCloseTo(3.3, 12);
});

test("loadTscircuit handles pcb_trace connectsTo pointing to an orphan pcb_port without throwing", () => {
  const dir = mkdtempSync(join(tmpdir(), "pcb-bench-orphan-"));
  try {
    const circuit = [
      {
        type: "pcb_board",
        center: { x: 0, y: 0 },
        width: 20,
        height: 20,
        num_layers: 2,
      },
      {
        type: "pcb_port",
        pcb_port_id: "pcb_port_orphan",
        source_port_id: "missing_source_port",
      },
      {
        type: "pcb_trace",
        pcb_trace_id: "trace_1",
        connectsTo: ["pcb_port_orphan"],
        route: [
          { route_type: "wire", x: 0, y: 0, width: 0.25, layer: "top" },
          { route_type: "wire", x: 5, y: 0, width: 0.25, layer: "top" },
        ],
      },
    ];
    writeFileSync(join(dir, "circuit.json"), JSON.stringify(circuit));
    const facts = loadTscircuit(dir);
    expect(facts.unsupported).toContain("trace missing logical net");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("matchTopology checks expected pin count for 2-pin passives and tolerates prototype net names", () => {
  // Expected 3-pin switch must not falsely match an actual 2-pin switch
  const [mismatch] = matchTopology(
    [{ role: "SW1", kind: "switch", pins: { "1": "A", "2": "B", "3": "C" } }],
    { SW1: { kind: "switch", pins: { "1": "N1", "2": "N2" } } },
  );
  expect(mismatch).toBeNull();

  // Net names matching Object.prototype keys must not falsely reject valid topology
  const [protoMatch] = matchTopology(
    [
      {
        role: "R1",
        kind: "resistor",
        pins: { "1": "constructor", "2": "toString" },
      },
    ],
    {
      R1: { kind: "resistor", pins: { "1": "valueOf", "2": "hasOwnProperty" } },
    },
  );
  expect(protoMatch).not.toBeNull();
});

test("visibleItem guards null payloads and redacts compound credential keys", () => {
  expect(visibleItem(null)).toBeNull();
  expect(visibleItem({ type: "response_item", payload: null })).toBeNull();

  const item = visibleItem({
    type: "response_item",
    payload: {
      type: "function_call",
      name: "fetch",
      arguments: {
        access_token: "super-secret-access",
        refresh_token: "super-secret-refresh",
        client_secret: "super-secret-client",
        "api-key": "super-secret-key",
        total_tokens: 128,
      },
    },
  });
  expect(item.arguments.access_token).toBe("[redacted credential]");
  expect(item.arguments.refresh_token).toBe("[redacted credential]");
  expect(item.arguments.client_secret).toBe("[redacted credential]");
  expect(item.arguments["api-key"]).toBe("[redacted credential]");
  expect(item.arguments.total_tokens).toBe(128);
});
