import { comfyDiscover, type ComfyDiscovery } from "@services/stHost/media";
import { releaseGpu, reserveGpu } from "@services/stHost/gpuBroker";
import { discoverAwake, discoverWaking } from "./comfyWake";
import { IMAGE_NO_MEMORY, IMAGE_UNAVAILABLE, ImageUnavailable, imageServerWait } from "../../image/serverWait";

jest.mock("@services/stHost/media", () => ({ comfyDiscover: jest.fn() }));
jest.mock("@services/stHost/gpuBroker", () => ({ reserveGpu: jest.fn(), releaseGpu: jest.fn() }));
jest.mock("./textPriority", () => ({ hostGenerating: async () => false, leaseOutsideTurns: async ({ acquire }: { acquire(): Promise<unknown> }) => acquire() }));

const down = async (): Promise<ComfyDiscovery> => { throw new Error("ComfyUI is not reachable (fetch failed)."); };
const signal = new AbortController().signal;

describe("waking ComfyUI for a picture", () => {
  beforeEach(() => {
    jest.mocked(comfyDiscover).mockReset().mockImplementation(down);
    jest.mocked(releaseGpu).mockReset().mockResolvedValue({ ok: true, released: false });
  });

  it("names a controller memory refusal as memory, not as a server that is down", async () => {
    jest.mocked(reserveGpu).mockReset().mockResolvedValue({ lease: null, brokered: false, refusal: "memory" });
    const error = await imageServerWait(signal, 1000, discoverWaking, true).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ImageUnavailable);
    expect((error as ImageUnavailable).message).toBe(IMAGE_NO_MEMORY);
    expect((error as ImageUnavailable).detail).toContain("for lack of memory");
    expect(jest.mocked(reserveGpu)).toHaveBeenCalledWith(expect.objectContaining({ startOnly: true }));
  });

  it("keeps the not-running line when the broker passes the request through without a memory refusal", async () => {
    jest.mocked(reserveGpu).mockReset().mockResolvedValue({ lease: null, brokered: false });
    const error = await imageServerWait(signal, 1000, discoverWaking, true).catch((caught: unknown) => caught);
    expect((error as ImageUnavailable).message).toBe(IMAGE_UNAVAILABLE);
  });

  it("uses the discovery when ComfyUI answers after all, refusal or not", async () => {
    const found = { nodes: {} } as ComfyDiscovery;
    const discover = jest.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce(found);
    const release = jest.fn(async () => undefined);
    await expect(discoverAwake({ discover, wake: async () => ({ brokered: false, refusal: "memory", release }) }, signal)).resolves.toBe(found);
    expect(release).toHaveBeenCalled();
  });
});
