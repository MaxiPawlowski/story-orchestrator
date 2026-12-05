import { DEFAULT_VECTOR_SOURCE, post } from "./vectors";

export async function vectorList(collectionId: string, source: string = DEFAULT_VECTOR_SOURCE): Promise<number[]> {
  const response = await post("/api/vector/list", { collectionId, source });
  if (!response.ok) throw new Error(`vector list failed: ${response.status}`);
  const data = await response.json() as unknown;
  return Array.isArray(data) ? data.map(Number).filter(Number.isFinite) : [];
}
