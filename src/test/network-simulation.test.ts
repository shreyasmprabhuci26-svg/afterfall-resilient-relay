import { describe, expect, it } from "vitest";

import { findRoute, SCENARIOS } from "@/lib/network-simulation";

describe("inter-reality failover routing", () => {
  it("reroutes emergency traffic around jammed channels", () => {
    const route = findRoute(
      "wakanda",
      "earth616",
      SCENARIOS.interference.interruptedChannels,
      SCENARIOS.interference.offlineNodes,
    );

    expect(route?.path).toEqual(["wakanda", "kamar-taj", "earth616"]);
    expect(route?.channelIds).not.toContain("wakanda-earth");
  });

  it("keeps Asgard reachable after the Kamar-Taj relay is lost", () => {
    const route = findRoute(
      "wakanda",
      "asgard",
      SCENARIOS["relay-loss"].interruptedChannels,
      SCENARIOS["relay-loss"].offlineNodes,
    );

    expect(route?.path).toEqual(["wakanda", "earth616", "asgard"]);
  });

  it("does not route packets into an offline destination", () => {
    const route = findRoute(
      "wakanda",
      "nova-prime",
      SCENARIOS["sector-blackout"].interruptedChannels,
      SCENARIOS["sector-blackout"].offlineNodes,
    );

    expect(route).toBeNull();
  });
});